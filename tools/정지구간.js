#!/usr/bin/env node
'use strict';
/* 영상 마감 점검: 화면이 거의 안 바뀌는 구간을 찾는다 (2026-10-20). 읽기만 한다.
 *
 * 쇼츠·릴스는 화면이 1.5~2초마다 바뀌어야 시청 지속이 버틴다. 프레임끼리의 밝기 차이(tblend difference →
 * signalstats YAVG)를 0.5초 칸으로 평균 내어, 평균이 기준보다 낮은 칸이 이어지는 구간을 「거의 멈춤」으로 본다.
 * 10-20 synkbrief 음식 사진 편 v3는 42초 중 22.5초(가장 긴 정지 6초), LAB 퀴즈 #4는 36초 중 4.5초였다.
 *
 *   node tools/정지구간.js <영상.mp4> [--기준 0.15] [--json]
 *
 * 기준(마감): 거의 멈춘 시간 합계가 길이의 15% 이하, 1.5초 넘는 정지는 끝 화면 말고 없게.
 * 끝 화면(10-21, 올리기 전 검사): 마지막 12초 안에서 화면 전체가 바뀐 마지막 프레임(차이 18 이상 — 컷·지우개 전환)부터
 * 끝까지를 잰다. v2 §2-4 「끝 화면은 4초 안팎」. 서서히 겹치는 전환은 컷으로 못 잡아 길게 잴 수 있다.
 * require('./정지구간.js').analyze(file)는 같은 셈을 돌려준다(tools/올리기전검사.js가 쓴다).
 * 프레임 끊김(12-08, analyzeStutter): 프레임 시각 기준으로 움직임 장 사이 간격(step ≥ 2 · dt 0.057~0.14초 · 인접 스텝 차 ≤ 1 · 4주기 이상)이 이어지는 연속 주기 끊김 합이 2.0초 이상이면 고칠 것.
 * 한계(11-16 흠 장부): 0.5초 칸 평균이라 칸 경계에 걸친 멈춤은 앞뒤 칸을 잃고, tblend가 내는 한 장짜리 튐(실제 장은 같다)에 칸 평균이 뛴다.
 * yuhobuilds 한도인수인계 5.30~7.40초 2.10초 멈춤을 1.5초로 재 지나갔다. 그 꼴은 tools/최종본검사.py 「화면멈춤」(장 단위, 확인할 것)이 잰다.
 * 이 셈을 장 단위로 바꾸면 지금 지나가는 옛 편(synkbrief 옛사진복원 11.7~13.6초 1.87초)이 고칠 것이 되어 여기는 그대로 둔다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CUT = 18;
const END_WINDOW = 12;

// 프레임 끊김(12-08): Seedance VFR(60Hz 타임베이스) 영상을 -ss 앞배치 · fps=24로 디코드하면 한 장 건너 중복 장이 끼어
// 실효 12fps로 뚝뚝 끊긴다(LAB_오팔린인사_mn_20261207 6.1초, LAB_녹틴진짜_mn_20261208 2.8초, PULSE_NOCTIN_데뷔티저 3.6초).
// 48fps 출력에 12fps 원본을 광학 흐름 없이 4장씩 반복한 판도 같은 끊김이다.
// 0.5초 칸 평균은 이 꼴을 정지 0%로 넘기고, 정수 1초 칸 집계는 구간 시작 위상에 따라 누락·과집계가 생긴다.
// 그래서 프레임 시각 기준으로 움직임 장(YAVG ≥ dupYavg) 사이의 간격(step ≥ 2, dt ∈ [minDt, maxDt], 인접 스텝 차 ≤ 1)이
// 일정 주기로 minSteps 이상 이어지는 연속 끊김 구간(segments)을 재어 총 길이가 minSeconds 이상이면 차단한다.
// 24fps→48fps 단순 2배 반복(dt ≈ 0.042s < minDt), UI 타이핑·화면 녹화의 불규칙 정지 묶음(step=1 연타 또는 스텝 급변),
// 네이티브 저프레임 컨테이너(step=1)는 오탐하지 않는다.
const STUTTER = Object.freeze({
  dupYavg: 0.12,        // 앞 프레임과 사실상 동일한 중복 장 기준(YAVG)
  minFrames: 18,        // 지나치게 짧은 클립 제외
  minMotionYavg: 0.6,   // 정지 구간이 아니라 실제로 움직이는 구간인지 확인
  minDt: 1 / 17.5,      // 실효 프레임률 17.5fps 미만(24fps-in-48fps 0.042s는 제외)
  maxDt: 0.14,          // ~7.1fps 초과의 주기 끊김 범위(12fps 0.083s · 30fps 풀다운 0.067~0.100s 포함, 저속 슬라이드 제외)
  maxStepJitter: 1,     // 연속 움직임 프레임 간격의 허용 흔들림(2-3 풀다운 허용, UI 불규칙 묶음 배제)
  minSteps: 4,          // 최소 4회 이상 연속된 주기 끊김 구간만 집계(약 0.33초 이상)
  minSeconds: 2.0,      // 총 끊김 길이 2.0초 이상이면 fail
});

function parseFrameDiffs(text) {
  const frames = [];
  let t = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.includes('pts_time:')) {
      const m = line.match(/pts_time:([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
      const parsedT = m ? Number(m[1]) : NaN;
      t = Number.isFinite(parsedT) ? parsedT : null;
    }
    const v = line.match(/YAVG=([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
    if (v && t != null) {
      const parsedV = Number(v[1]);
      if (Number.isFinite(parsedV)) frames.push([t, parsedV]);
    }
  }
  return frames;
}

function mediaGateBin(env = process.env) {
  if (env.SYNK_MEDIA_GATE_BIN) return path.resolve(env.SYNK_MEDIA_GATE_BIN);
  if (env.SYNK_MEDIA_GATE_DIR) return path.resolve(env.SYNK_MEDIA_GATE_DIR, require('./media-gate-rs/install.cjs').BIN_NAME);
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'media-gate-rs', 'synk-media-gate.exe');
  }
  const xdg = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'media-gate-rs', 'synk-media-gate');
}

// 12-09 Wave 4: synk-media-gate freeze-check(같은 270폭 Y 평면의 이웃 장 차이 평균을 AVX2 SAD로)를 먼저 쓴다.
// tblend + signalstats와 시각 · 값이 같다(실영상 · yuv420p/422p/444p · rgb24 · VFR 실측). 10비트처럼 확인 안 된 입력은
// Rust가 스스로 거절한다. SYNK_STILL_ENGINE=ffmpeg · 미설치 · 실패 · 형식 오류면 null → 아래 tblend 경로.
function rustFrameDiffs(file, env = process.env) {
  if (String(env.SYNK_STILL_ENGINE || '').toLowerCase() === 'ffmpeg') return null;
  const bin = mediaGateBin(env);
  if (!fs.existsSync(bin)) return null;
  const got = rustFrameDiffsOrWhy(bin, path.resolve(file), env);
  if (typeof got === 'string') {
    // 실행기가 있고 켜져 있는데 못 쓸 때만 한 줄 남긴다(꺼 두었거나 없는 PC는 조용히 tblend로)
    process.stderr.write(`[media-gate] 정지구간 폴백: ${got}\n`);
    return null;
  }
  return got;
}

// 첫 장과 마지막 장 사이 폭과 인접 간격의 가운데값(최소 0.001초)
function spanStep(frames) {
  if (frames.length < 2) return { span: 0, step: 0.001 };
  const gaps = [];
  for (let i = 1; i < frames.length; i++) gaps.push(frames[i][0] - frames[i - 1][0]);
  gaps.sort((a, b) => a - b);
  const mid = gaps.length % 2 ? gaps[(gaps.length - 1) / 2] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2;
  return { span: frames[frames.length - 1][0] - frames[0][0], step: Math.max(0.001, mid) };
}

// 쓸 수 있으면 frames, 못 쓰면 그 까닭(글)
function rustFrameDiffsOrWhy(bin, abs, env) {
  const r = spawnSync(bin, ['freeze-check', '--', abs], { env, encoding: 'utf8', windowsHide: true, timeout: 200000, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return `실행 실패(${r.error.code || r.error.message})`;
  if (r.status !== 0) return `종료 ${r.status}`;
  let j;
  try {
    j = JSON.parse(String(r.stdout || '').trim());
  } catch {
    return 'JSON 아님';
  }
  const frames = j && j.frames;
  if (!Array.isArray(frames) || frames.length < 1) return 'frames 없음';
  if (!Number.isInteger(j.stream) || j.stream < 0) return '스트림 번호 형식 오류';
  let prevT = -Infinity;
  for (const p of frames) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return '장 형식 오류';
    if (p[1] < 0 || p[1] > 255 || p[0] < prevT) return '장 값 · 순서 오류';
    prevT = p[0];
  }
  // 누락 · 잘린 목록 차단: 실제 비디오 스트림이 하나뿐이고 Rust가 디코딩한 그 스트림이어야 하며,
  // 헤더의 장 수(tblend는 nb_frames − 1장)와 맞아야 쓴다. 장 수를 모르는 컨테이너는 tblend로.
  const vs = probeVideoStream(abs, env);
  if (!vs) return '비디오 스트림 확인 실패';
  if (vs.index !== j.stream) return `스트림 번호 다름(${j.stream}, 실제 ${vs.index})`;
  if (vs.nbFrames == null) return '장 수 모름';
  if (frames.length !== vs.nbFrames - 1) return `장 수 다름(${frames.length}, 헤더 ${vs.nbFrames - 1})`;
  // 시간 범위: 첫 장과 마지막 장 사이 폭(start_time 기준과 무관)에 인접 간격 둘을 더해 길이 − 1초에 못 미치면 잘린 목록이다.
  if (vs.dur != null) {
    const { span, step } = spanStep(frames);
    if (span + 2 * step < vs.dur - 1.0) return '시간 범위 모자람';
  }
  return frames;
}

// 엔진과 상관없는 완전성 검사(Fable 5.2 Wave 4 검토): 잘린 MP4는 FFmpeg가 종료 0으로 앞부분만 내므로 tblend 결과도
// 헤더 장 수 · 길이와 대 본다. 장 수가 모자라면서 시간 폭도 길이 − 1초에 못 미치면 뒷부분이 잘린 것이라 오류로 막는다.
// 편집 목록 때문에 한두 장만 모자란 정상 영상은 시간 폭이 길이를 채우므로 걸리지 않는다.
function assertComplete(frames, meta) {
  if (!meta || meta.nbFrames == null || meta.dur == null) return;
  if (frames.length >= meta.nbFrames - 1) return;
  const { span, step } = spanStep(frames);
  if (frames.length < 2 || span + 2 * step < meta.dur - 1.0) {
    throw new Error(`영상을 끝까지 읽지 못했다(장 ${frames.length}/${meta.nbFrames - 1}, 폭 ${span.toFixed(2)}초/길이 ${meta.dur.toFixed(2)}초) — 파일이 잘렸을 수 있다`);
  }
}

// 모든 스트림을 읽어 표지 그림이 아닌 비디오 스트림이 정확히 하나일 때 그 번호 · nb_frames(정수 2 이상, 아니면 null) ·
// 길이(1초 넘게, 스트림 우선 · 없으면 컨테이너, 아니면 null)를 낸다. 실패하거나 비디오 스트림이 하나가 아니면 null.
function probeVideoStream(abs, env = process.env) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=index,codec_type,nb_frames,duration,start_time:stream_disposition=attached_pic:format=duration,start_time',
    '-of', 'json', abs], { env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (r.error || r.status !== 0) return null;
  let probe;
  try { probe = JSON.parse(String(r.stdout || '')); } catch { return null; }
  const streams = (probe && Array.isArray(probe.streams)) ? probe.streams : [];
  const videos = streams.filter((s) => s && s.codec_type === 'video' && !(s.disposition && Number(s.disposition.attached_pic) === 1));
  if (videos.length !== 1) return null;
  const vs = videos[0];
  const fmt = (probe && probe.format) || {};
  const num = (v) => (v == null || v === '' || v === 'N/A' ? NaN : Number(v));
  const index = num(vs.index);
  if (!Number.isInteger(index) || index < 0) return null;
  const nb = num(vs.nb_frames);
  const nbFrames = Number.isInteger(nb) && nb >= 2 ? nb : null;
  const sd = num(vs.duration);
  const fd = num(fmt.duration);
  let dur = Number.isFinite(sd) ? sd : (Number.isFinite(fd) ? fd : null);
  if (!(dur > 1.0)) dur = null;
  return { index, nbFrames, dur };
}

// 프레임마다 [시각, 앞 프레임과의 밝기 차이 평균]을 읽는다. 실패하면 오류.
function frameDiffs(file) {
  if (process.env.SYNK_CORTEX_NATIVE === 'require') {
    const { diffs } = require('./media-gate-rs/native.cjs').prepublish(file, { audio: false });
    assertComplete(diffs, probeVideoStream(path.resolve(file)));
    return diffs;
  }
  const fast = process.env.SYNK_CORTEX_NATIVE !== 'off' && rustFrameDiffs(file);
  if (fast) return fast;
  // ffmpeg 필터 인자 안의 「C:」 콜론을 피하려고 임시 폴더에서 상대 경로로 쓴다.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '정지구간-'));
  try {
    const out = 'diff.txt';
    const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path.resolve(file), '-vf',
      `scale=270:-1,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=${out}`,
      '-an', '-f', 'null', '-'], { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw new Error('ffmpeg 실패: ' + String(r.stderr || '').trim().split('\n').slice(-2).join(' '));
    const frames = parseFrameDiffs(fs.readFileSync(path.join(dir, out), 'utf8'));
    assertComplete(frames, probeVideoStream(path.resolve(file)));
    return frames;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function medianGap(valid, fromIdx, toIdx, fallback) {
  const gaps = [];
  for (let i = Math.max(1, fromIdx); i <= Math.min(valid.length - 1, toIdx); i++) {
    const g = valid[i][0] - valid[i - 1][0];
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return fallback;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

function analyzeStutter(frames, opts = {}) {
  const o = { ...STUTTER, ...opts };
  const valid = [];
  for (const pair of frames || []) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const [t, v] = pair;
    if (!Number.isFinite(t) || !Number.isFinite(v) || t < 0) continue;
    valid.push([t, v]);
  }
  if (valid.length < o.minFrames) {
    return { pass: true, seconds: 0, worstFps: null, worstDupRatio: 0, segments: [] };
  }
  valid.sort((a, b) => a[0] - b[0]);
  const motionIdx = [];
  for (let i = 0; i < valid.length; i++) if (valid[i][1] >= o.dupYavg) motionIdx.push(i);
  const rawRuns = [];
  let cur = null;
  for (let k = 1; k < motionIdx.length; k++) {
    const i0 = motionIdx[k - 1];
    const i1 = motionIdx[k];
    const step = i1 - i0;
    const dt = valid[i1][0] - valid[i0][0];
    const yavg = valid[i1][1];
    const isStutterStep = step >= 2 && dt >= o.minDt - 1e-6 && dt <= o.maxDt + 1e-6;
    if (isStutterStep) {
      if (cur && Math.abs(step - cur.lastStep) <= o.maxStepJitter) {
        cur.endIdx = i1;
        cur.endT = valid[i1][0];
        cur.steps++;
        cur.lastStep = step;
        cur.stepList.push(step);
        if (yavg > cur.maxYavg) cur.maxYavg = yavg;
      } else {
        if (cur) rawRuns.push(cur);
        cur = {
          startIdx: i0, endIdx: i1,
          startT: valid[i0][0], endT: valid[i1][0],
          steps: 1, firstStep: step, lastStep: step,
          stepList: [step],
          maxYavg: Math.max(valid[i0][1], yavg),
        };
      }
    } else if (cur) {
      rawRuns.push(cur);
      cur = null;
    }
  }
  if (cur) rawRuns.push(cur);
  let rawTotalSec = 0;
  const segments = [];
  let nextKeptStartIdx = -1;
  for (let ri = rawRuns.length - 1; ri >= 0; ri--) {
    const r = rawRuns[ri];
    let startIdx = r.startIdx;
    let startT = r.startT;
    let endIdx = r.endIdx;
    let endT = r.endT;
    let steps = r.steps;
    let totalFrames = endIdx - startIdx;
    let duration = endT - startT;
    if (r.maxYavg < o.minMotionYavg || duration <= 0 || totalFrames <= 0) continue;
    const frameDur = duration / totalFrames;
    // 영상 첫 장부터 주기 반복이 시작될 때 앞 첫 주기 보정(30fps 2-3 풀다운 포함):
    // 실제 tblend 출력은 0번 장이 없어 leadFrames = startIdx + 1, 합성 입력은 leadFrames = startIdx.
    if (startIdx > 0 && ri === 0) {
      let allLeadDup = true;
      for (let j = 0; j < startIdx; j++) if (valid[j][1] >= o.dupYavg) { allLeadDup = false; break; }
      if (allLeadDup) {
        const leadDur = medianGap(valid, 1, 5, frameDur);
        const leadIsTblend = valid[0][0] > leadDur * 0.5;
        const leadFrames = leadIsTblend ? startIdx + 1 : startIdx;
        const leadStartT = leadIsTblend ? Math.max(0, valid[0][0] - leadDur) : valid[0][0];
        const leadDt = startT - leadStartT;
        if (leadFrames >= 2 && Math.abs(leadFrames - r.firstStep) <= o.maxStepJitter
          && leadDt >= o.minDt - 1e-6 && leadDt <= o.maxDt + 1e-6) {
          startT = leadStartT;
          duration = endT - startT;
          steps += 1;
          totalFrames += leadFrames;
        }
      }
    }
    // 구간 바로 뒤가 중복 장으로 이어질 때 마지막 주기 1스텝 보정:
    // 실제로 채택된 다음 구간이 같은 endIdx에서 곧바로 시작할 때만 중복 집계를 막기 위해 보정을 건너뛴다(버려진 1스텝 후보는 무시).
    // 정지 직전 보폭(holdStep)은 구간 안의 주기 반복(2-3 풀다운 · 10fps@24fps · 11fps@30fps 등)을 최장 접미사 일치로 예측한다.
    const nextSharesEnd = nextKeptStartIdx === endIdx;
    if (!nextSharesEnd) {
      let holdStep = r.lastStep;
      const sl = r.stepList;
      const maxSuffix = Math.min(32, sl.length - 1);
      suffixSearch:
      for (let len = maxSuffix; len >= 1; len--) {
        for (let pos = sl.length - 2; pos >= len - 1; pos--) {
          let match = true;
          for (let j = 0; j < len; j++) {
            if (sl[pos - j] !== sl[sl.length - 1 - j]) { match = false; break; }
          }
          if (match) {
            holdStep = sl[pos + 1];
            break suffixSearch;
          }
        }
      }
      const tailCap = r.lastStep + o.maxStepJitter - 1;
      let maxTail = 0;
      while (endIdx + 1 + maxTail < valid.length && maxTail < tailCap && valid[endIdx + 1 + maxTail][1] < o.dupYavg) {
        maxTail++;
      }
      const reachesEof = endIdx + maxTail === valid.length - 1;
      const followedByHold = !reachesEof && maxTail >= holdStep - 1 && (
        maxTail >= Math.max(r.lastStep, holdStep)
        || (endIdx + 1 + maxTail < valid.length && valid[endIdx + 1 + maxTail][1] < o.dupYavg)
      );
      const useTail = reachesEof ? maxTail : (followedByHold ? Math.min(maxTail, holdStep - 1) : 0);
      if (useTail > 0) {
        const tailEndIdx = endIdx + useTail;
        const tailDt = valid[tailEndIdx][0] - endT;
        const fallbackDur = medianGap(valid, tailEndIdx - 4, tailEndIdx, frameDur);
        const nextGap = tailEndIdx + 1 < valid.length ? valid[tailEndIdx + 1][0] - valid[tailEndIdx][0] : NaN;
        const lastFrameDur = (Number.isFinite(nextGap) && nextGap > 0)
          ? (tailDt + nextGap <= o.maxDt + 1e-6 ? nextGap : fallbackDur)
          : fallbackDur;
        const tailFullDt = tailDt + lastFrameDur;
        const tailFrames = useTail + 1;
        const fullTailStep = tailFrames >= Math.max(2, r.lastStep - o.maxStepJitter);
        if (tailDt >= 0 && tailFullDt >= o.minDt - 1e-6 && tailFullDt <= o.maxDt + 1e-6 && (!reachesEof || fullTailStep)) {
          endIdx = tailEndIdx;
          endT = valid[endIdx][0] + lastFrameDur;
          duration = endT - startT;
          steps += 1;
          totalFrames += tailFrames;
        }
      }
    }
    if (steps < o.minSteps) continue;
    nextKeptStartIdx = startIdx;
    rawTotalSec += duration;
    const effFps = Math.round((steps / duration) * 10) / 10;
    const dupRatio = Math.round(((totalFrames - steps) / totalFrames) * 1000) / 1000;
    segments.push({
      start: Math.round(startT * 100) / 100,
      end: Math.round(endT * 100) / 100,
      duration: Math.round(duration * 100) / 100,
      frames: totalFrames,
      steps,
      effFps,
      dupRatio,
    });
  }
  segments.reverse();
  // 6자리 pts_time 잘림 오차(1e-4초)만 허용하고 표시 반올림과 판정 경계를 분리한다
  const pass = rawTotalSec < o.minSeconds - 1e-4;
  const seconds = pass
    ? Math.floor(rawTotalSec * 100 + 1e-9) / 100
    : Math.round(rawTotalSec * 100) / 100;
  return {
    pass,
    seconds,
    worstFps: segments.length ? Math.min(...segments.map((s) => s.effFps)) : null,
    worstDupRatio: segments.length ? Math.max(...segments.map((s) => s.dupRatio)) : 0,
    segments,
  };
}

function analyzeFrames(frames, threshold = 0.15) {
  const bins = new Map();
  for (const [t, v] of frames) {
    const b = Math.floor(t * 2) / 2;
    if (!bins.has(b)) bins.set(b, []);
    bins.get(b).push(v);
  }
  const keys = [...bins.keys()].sort((a, b) => a - b);
  const length = keys.length ? keys[keys.length - 1] + 0.5 : 0;
  const runs = [];
  let run = null;
  let still = 0;
  for (const key of keys) {
    const list = bins.get(key);
    const avg = list.reduce((a, b) => a + b, 0) / list.length;
    if (avg < threshold) {
      still += 0.5;
      if (run) run.end = key + 0.5; else run = { start: key, end: key + 0.5 };
    } else if (run) { runs.push(run); run = null; }
  }
  if (run) runs.push(run);
  const long = runs.filter((x) => x.end - x.start > 1.5);
  const endCard = (x) => length - x.end < 0.6;
  const pass = still <= length * 0.15 && long.every(endCard);
  // 끝 화면: 마지막 프레임 시각 기준으로 잰다(0.5초 칸 끝이 아니라).
  const last = frames.length ? frames[frames.length - 1][0] : 0;
  const cut = [...frames].reverse().find(([t, v]) => v >= CUT && t >= last - END_WINDOW);
  const end = cut ? { start: cut[0], length: last - cut[0] + (frames.length > 1 ? last - frames[frames.length - 2][0] : 0) } : null;
  const stutter = analyzeStutter(frames);
  return { length, still, ratio: length ? still / length : 0, longest: Math.max(0, ...runs.map((x) => x.end - x.start)),
    runs: long.map((x) => ({ ...x, endCard: endCard(x) })), pass, allPass: pass && stutter.pass, end, stutter };
}

function analyze(file, { threshold = 0.15, passData } = {}) {
  if (passData) assertComplete(passData.diffs, probeVideoStream(path.resolve(file)));
  return { file, ...analyzeFrames(passData?.diffs ?? frameDiffs(file), threshold) };
}

function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--기준');
  if (!file || !fs.existsSync(file)) {
    console.error('사용: node tools/정지구간.js <영상.mp4> [--기준 0.15] [--json]');
    process.exitCode = 2;
    return;
  }
  const k = args.indexOf('--기준');
  const threshold = k > -1 ? Number(args[k + 1]) : 0.15;
  let report;
  try { report = analyze(file, { threshold }); } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const failed = report.allPass === false || !report.pass || (report.stutter && !report.stutter.pass);
  if (args.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
    if (failed) process.exitCode = 3;
    return;
  }
  console.log(`${path.basename(file)} · ${report.length.toFixed(1)}초 중 거의 멈춘 시간 ${report.still.toFixed(1)}초(${Math.round(report.ratio * 100)}%) · 가장 긴 정지 ${report.longest.toFixed(1)}초 · ${failed ? '고칠 것 있음' : '통과'}`);
  for (const x of report.runs) console.log(`  ${x.start.toFixed(1)}~${x.end.toFixed(1)}초 (${(x.end - x.start).toFixed(1)}초)${x.endCard ? ' · 끝 화면' : ''}`);
  console.log(report.end ? `  끝 화면 ${report.end.length.toFixed(1)}초(${report.end.start.toFixed(1)}초 컷부터)` : `  끝 화면: 마지막 ${END_WINDOW}초 안에 화면 전체가 바뀌는 컷이 없어 재지 못함`);
  if (report.stutter && report.stutter.seconds > 0) {
    const 구간 = report.stutter.segments.slice(0, 5).map((s) => `${s.start.toFixed(2)}~${s.end.toFixed(2)}초(${s.effFps}fps)`).join(', ')
      + (report.stutter.segments.length > 5 ? ` 외 ${report.stutter.segments.length - 5}곳` : '');
    console.log(`  프레임 끊김: ${report.stutter.seconds.toFixed(2)}초(최저 실효 ${report.stutter.worstFps}fps · 중복 ${Math.round(report.stutter.worstDupRatio * 100)}% · 구간 ${구간}) · ${report.stutter.pass ? '주의' : '고칠 것 있음'}`);
  }
  if (failed) process.exitCode = 3;
}

if (require.main === module) main();

module.exports = { analyze, analyzeFrames, analyzeStutter, parseFrameDiffs, frameDiffs, rustFrameDiffs, mediaGateBin, STUTTER, CUT, END_WINDOW };
