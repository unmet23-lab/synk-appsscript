import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ffmpegBin, inputArgs, readJson, runFfprobe } from './공용.mjs';
import { INTRO_XFADE_SEC } from './렌더.mjs';
import { srtCues } from './발행패키지.mjs';
import { isOrphanLine } from './자막.mjs';
import { checkIntroTiming, INTRO_SCENE_CHANGE_SEC } from '../스튜디오/intro_narration.mjs';

// 돌리는 절반 크기로 재고, 자막은 studio.rs의 1080p 글꼴 크기로 두 행을 읽는다.
const WIDTH = 960, HEIGHT = 540;
const CAPTION_WIDTH = 816, LINE_HEIGHT = 56;
const INK = 183;
const FPS = 30; // Rust 렌더러의 돌리 사각형 타임라인

// 카드 가운데의 글자 획만 찾는다. 한 줄 자막 위의 화자 표시(44×3px)와 카드 테두리는 글줄로 세지 않는다.
function captionLine(gray, top) {
  let left = CAPTION_WIDTH, right = -1, rows = 0;
  for (let y = top; y < top + LINE_HEIGHT; y++) {
    const row = y * CAPTION_WIDTH;
    let hasStroke = false;
    for (let x = 1; x < CAPTION_WIDTH - 1; x++) {
      if (gray[row + x] < INK) continue;
      const from = x;
      while (x + 1 < CAPTION_WIDTH && gray[row + x + 1] >= INK) x++;
      if (x - from >= 20 || gray[row + Math.max(0, from - 3)] > 120 ||
          gray[row + Math.min(CAPTION_WIDTH - 1, x + 3)] > 120) continue;
      left = Math.min(left, from);
      right = Math.max(right, x);
      hasStroke = true;
    }
    if (hasStroke) rows++;
  }
  const centered = Math.abs((left + right - CAPTION_WIDTH) / 2) <= Math.max(20, (right - left) * 0.12);
  return rows >= 6 && centered ? { left, right } : null;
}

function hasWordSpace(gray, line) {
  // SUIT SemiBold 42px의 공백 폭은 10px다. '물'처럼 자모가 떨어진 글자도 한 덩어리로 읽도록 행 전체 높이에서 잰다.
  let gap = 0;
  for (let x = line.left; x <= line.right; x++) {
    let y = LINE_HEIGHT;
    while (y < 2 * LINE_HEIGHT && gray[y * CAPTION_WIDTH + x] < INK) y++;
    gap = y < 2 * LINE_HEIGHT ? 0 : gap + 1;
    if (gap >= 10) return true;
  }
  return false;
}

function readFrames(file, { first, count, last = first + count - 1, fps, width, height, filter }) {
  const startSec = seekFrame(first, fps), duration = (last - first + 2) / fps;
  const bytes = width * height * count;
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-nostdin', '-loglevel', 'error', '-threads', '6', '-filter_threads', '2',
    ...inputArgs(path.resolve(file), ['-ss', String(startSec), '-t', String(duration)]), '-map', '0:v:0', '-an',
    '-vf', filter + ',format=gray', '-threads:v', '1', '-frames:v', String(count), '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'],
  { windowsHide: true, timeout: Math.max(30_000, Math.ceil(duration * 2000)), maxBuffer: bytes + 65536 });
  if (r.error || r.status !== 0 || r.stdout?.length !== bytes) {
    throw new Error(startSec.toFixed(3) + '초 영상 표본을 읽지 못했습니다. ' + String(r.error?.message || r.stderr || '').trim().slice(-400));
  }
  return r.stdout;
}

function probeVideo(file) {
  const r = runFfprobe(['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate,nb_frames',
    '-of', 'json', ...inputArgs(path.resolve(file))]);
  const stream = r.status === 0 && JSON.parse(r.stdout).streams?.[0];
  const [n, d] = String(stream?.avg_frame_rate).split('/').map(Number);
  const fps = n / d;
  if (!(fps > 0 && fps <= 240)) throw new Error('본편 영상의 프레임률을 읽지 못했습니다.');
  return { fps, frames: Number(stream.nb_frames) || Infinity };
}

// -ss가 소수점 반올림 때문에 해당 프레임을 지나지 않도록 프레임 경계 바로 앞에서 읽는다.
const seekFrame = (frame, fps) => Math.max(0, (frame - 0.01) / fps);

function* captionFrames(file, frames, fps) {
  const height = 2 * LINE_HEIGHT, size = CAPTION_WIDTH * height;
  for (let i = 0; i < frames.length;) {
    const first = frames[i];
    let end = i + 1;
    // 같은 구간은 한 번만 디코딩한다. 긴 무자막 구간은 건너뛰고 표본 버퍼는 약 3MB로 제한한다.
    while (end < frames.length && end - i < 32 && frames[end] - first <= 60 * fps) end++;
    const batch = frames.slice(i, end);
    const select = batch.map(frame => 'eq(n,' + (frame - first) + ')').join('+');
    const filter = "select='" + select + "',scale=1920:1080,crop=" + CAPTION_WIDTH + ':' + height + ':552:908';
    const pixels = readFrames(file, { first, last: batch.at(-1), count: batch.length, fps, width: CAPTION_WIDTH, height, filter });
    for (const [j, frame] of batch.entries()) yield [frame, pixels.subarray(j * size, (j + 1) * size)];
    i = end;
  }
}

function checkCaptions(file, cues, manifest, offset, fps) {
  if (!manifest.studio.hardsubs16x9 || !manifest.hardsubs?.length) throw new Error('스튜디오 본편에 그릴 한국어 자막이 없습니다.');
  // 렌더러처럼 본편과 인트로 길이를 각각 프레임 경계에 맞춘다. 디졸브 뒤에 보이는 부분의 가운데를 고른다.
  const introFrames = Math.round(offset * fps);
  const frameAt = sec => introFrames + Math.round(sec * fps);
  const visibleFrom = frameAt(offset ? INTRO_XFADE_SEC : 0);
  const samples = new Map();
  const sample = (start, stop, text) => {
    const first = Math.max(start, visibleFrom);
    if (first < stop && /[\p{L}\p{N}]/u.test(text)) samples.set(Math.floor((first + stop) / 2), text);
  };
  for (const c of cues) sample(frameAt(c.startMs / 1000), frameAt(c.endMs / 1000), c.text);
  if (!samples.size) throw new Error('한국어 자막의 영상 표본을 고를 수 없습니다.');
  const hardsubs = manifest.hardsubs.map((h, i) => ({
    start: frameAt(h.startSec), stop: frameAt(h.endSec), text: h.text, number: i + 1,
  })).sort((a, b) => a.start - b.start);
  for (const h of hardsubs) sample(h.start, h.stop, h.text);
  const twoLines = new Set(), orphans = new Map();
  for (const [frame, pixels] of captionFrames(file, [...samples.keys()].sort((a, b) => a - b), fps)) {
    const active = hardsubs.findLast(h => h.start <= frame && frame < h.stop && h.text?.trim());
    const sec = (frame / fps).toFixed(3);
    const lower = captionLine(pixels, LINE_HEIGHT);
    if (!active || !lower) {
      throw new Error(sec + '초 영상에서 한국어 자막을 확인하지 못했습니다. ' + samples.get(frame).replace(/\s+/g, ' '));
    }
    if (captionLine(pixels, 0)) {
      twoLines.add(active.number);
      if (!orphans.has(active.number) && !hasWordSpace(pixels, lower)) orphans.set(active.number, '화면 ' + active.number + '번 (' + sec + '초)');
    }
  }
  return { captions: samples.size, twoLineCaptions: twoLines.size, orphanCues: [...orphans.values()] };
}

// 밝은 획의 밝기를 가중치로 삼아 분포의 폭과 높이(표준편차의 2배)를 잰다.
// 한 획이 안티앨리어싱 경계에서 생기고 사라져도 전체 글자 영역은 연속적으로 변한다.
function measureOled(gray, [left, top, width, height]) {
  let mass = 0, sx = 0, sy = 0, xx = 0, yy = 0;
  for (let y = 0; y < height; y++) {
    const row = (top + y) * WIDTH + left;
    for (let x = 0; x < width; x++) {
      const weight = gray[row + x] - 110;
      if (weight <= 0) continue;
      mass += weight;
      sx += x * weight; sy += y * weight;
      xx += x * x * weight; yy += y * y * weight;
    }
  }
  if (mass < 1000) return null;
  return { width: 2 * Math.sqrt(Math.max(0, xx / mass - (sx / mass) ** 2)),
    height: 2 * Math.sqrt(Math.max(0, yy / mass - (sy / mass) ** 2)) };
}

function checkDolly(file, manifest, dir, offset, { fps, frames }) {
  if (!manifest.studio.dollyVideo) return { pairs: 0, maxJumpPx: 0 };
  const track = readJson(path.resolve(dir, manifest.studio.dollyRects));
  const rects = Array.isArray(track) ? track : track.rects;
  if (!Array.isArray(rects) || !rects.length) throw new Error('돌리의 OLED 위치 기록이 비었습니다.');
  if (!rects.every(r => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) &&
      r[0] >= 0 && r[1] >= 0 && r[2] > 0 && r[3] > 0 && r[0] + r[2] <= WIDTH * 2 && r[1] + r[3] <= HEIGHT * 2)) {
    throw new Error('돌리의 OLED 위치가 화면 범위를 벗어났습니다.');
  }
  // 디졸브 뒤부터 같은 글이 보이는 이웃 프레임만 비교한다. 한 번에 30프레임만 디코딩한다.
  const start = Math.ceil((offset + (offset ? INTRO_XFADE_SEC : 0)) * fps);
  const end = Math.min(frames, Math.ceil((offset + rects.length / FPS) * fps));
  let prior = null, pairs = 0, maxJumpPx = 0;
  for (let from = start; from < end; from += 30) {
    const count = Math.min(30, end - from);
    const pixels = readFrames(file, { first: from, count, fps, width: WIDTH, height: HEIGHT, filter: 'scale=960:540' });
    for (let j = 0; j < count; j++) {
      const sec = (from + j) / fps - offset;
      const [x, y, w, h] = rects[Math.min(rects.length - 1, Math.max(0, Math.round(sec * FPS)))];
      const roi = [Math.ceil(x / 2) + 4, Math.ceil(y / 2) + 4, Math.floor(w / 2) - 8, Math.floor(h / 2) - 8];
      const frame = pixels.subarray(j * WIDTH * HEIGHT, (j + 1) * WIDTH * HEIGHT);
      const size = measureOled(frame, roi);
      const chapter = manifest.chapters?.findLastIndex(c => c.audioStartSec <= sec);
      const speaker = manifest.speakerSegments?.find(s => s.startSec <= sec && sec < s.endSec)?.speaker;
      if (size && prior?.size && prior.chapter === chapter && prior.speaker === speaker) {
        for (const axis of ['width', 'height']) {
          const jump = Math.abs(size[axis] - prior.size[axis]);
          if (jump > Math.max(2, prior.size[axis] * 0.035)) {
            const dimension = axis === 'width' ? '폭' : '높이';
            throw new Error((offset + sec).toFixed(3) + '초 돌리에서 이웃 프레임의 OLED 글자 ' + dimension + '이 ' +
              (prior.size[axis] * 2).toFixed(1) + 'px에서 ' + (size[axis] * 2).toFixed(1) + 'px로 튑니다.');
          }
          maxJumpPx = Math.max(maxJumpPx, jump * 2);
        }
        pairs++;
      }
      prior = { size, chapter, speaker };
    }
  }
  if (end - start >= 2 && !pairs) throw new Error('돌리 영상에 크기를 비교할 글자 표본이 없습니다.');
  return { pairs, maxJumpPx: Number(maxJumpPx.toFixed(2)) };
}

export function inspectLongform({ episodeDir, videoPath, manifest, meta = {}, koText, enText, log = console.log }) {
  const ko = [...srtCues(koText)];
  const en = [...srtCues(enText)];
  const sidecarOrphans = [];
  for (const [language, cues] of [['ko', ko], ['en', en]]) {
    if (!cues.length) throw new Error(language + ' 자막에 표시할 줄이 없습니다.');
    if (manifest.studio && language === 'ko') continue;
    for (const c of cues) {
      if (isOrphanLine(c.text.split(/\r?\n/))) sidecarOrphans.push(language + ' ' + (c.startMs / 1000) + '초');
    }
  }
  if (sidecarOrphans.length) log('⚠ 별도 SRT에서 둘째 줄에 한 낱말만 남은 자막 ' + sidecarOrphans.length + '개 (' + sidecarOrphans.slice(0, 8).join(', ') + ')');
  const offset = meta.introOffsetSec ?? 0;
  if (!Number.isFinite(offset) || offset < 0) throw new Error('인트로 전환 시각을 읽을 수 없습니다.');
  checkIntroTiming(meta.introNarration, Math.min(offset, INTRO_SCENE_CHANGE_SEC));
  if (!fs.statSync(videoPath).isFile()) throw new Error('검사할 본편 영상이 없습니다.');
  if (!manifest.studio) {
    log('별도 자막으로 발행하는 본편의 한국어와 영어 SRT를 확인했습니다.');
    return { captions: 0, pairs: 0, orphanCues: sidecarOrphans };
  }
  const video = probeVideo(videoPath);
  const captions = checkCaptions(videoPath, ko, manifest, offset, video.fps);
  if (captions.orphanCues.length) log('⚠ 화면에서 둘째 줄에 한 낱말만 남은 자막 ' + captions.orphanCues.length + '개 (' + captions.orphanCues.slice(0, 8).join(', ') + ')');
  const dolly = checkDolly(videoPath, manifest, episodeDir, offset, video);
  log('본편 자막 표본 ' + captions.captions + '개에서 두 줄 자막 ' + captions.twoLineCaptions + '개를 확인했습니다. 돌리 ' + dolly.pairs + '쌍의 글자 영역 크기 최대 차이 ' + dolly.maxJumpPx + 'px');
  return { ...captions, ...dolly };
}
