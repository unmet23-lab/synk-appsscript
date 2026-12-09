// 효과음 트랙 — 큐 시트의 효과음을 프레임 번호에 못 박아 얹는다(2026-12-07 Track C).
// ffmpeg로 렌더 뒤에 따로 얹으면 VFR · 인코더 지연으로 1~2프레임 밀릴 수 있어, 매일 숏폼은 Remotion 안에서 바로 얹는다.
// 트랙 JSON은 node tools/sfx_사전.mjs 리모션변환 --큐 <sfx_큐.json> --매칭 <매칭결과.json> --remotion <편>/remotion --실행 이 만든다
// (src/sfx_트랙.json과 public/sfx/의 CC0 효과음).
//
// 편에서 쓰는 법:
//   import track from './sfx_트랙.json';
//   import { SfxTrack, type SfxCueItem } from './lib/SfxTrack';
//   <SfxTrack cues={track.events as SfxCueItem[]} sourceFps={track.fps} duckRanges={[{ fromFrame: 45, toFrame: 120 }]} />
// sourceFps={track.fps}를 늘 넘긴다. atSec가 없는 옛 프레임 전용 트랙은 sourceFps로 프레임을 비례해 옮긴다
// (넘기지 않으면 30fps 트랙으로 본다 — 30fps 옛 트랙을 60fps 컴포지션에 얹어도 같은 초에 울린다. 24fps 등은 꼭 넘긴다).
// duckRanges는 말(내레이션 · 대사)이 나오는 프레임 구간이다. 그 안에서는 효과음만 duckDb(기본 7dB)만큼 부드럽게 낮춘다.
import React from 'react';
import { Audio, Sequence, interpolate, staticFile, useVideoConfig } from 'remotion';

export type SfxCueItem = {
  /** 큐 id(e01 · b01 · f01 …) */
  id: string;
  /** 시작 프레임 — Math.round(atSec * fps) */
  fromFrame: number;
  /** 길이(프레임) */
  durationFrames: number;
  /** public 기준 경로(예: 'sfx/ov_1234_whoosh.wav') */
  src: string;
  /** 선형 음량(gainDb를 바꾼 값, 1 = 0dB) */
  volume: number;
  fadeInFrames?: number;
  fadeOutFrames?: number;
  /** 사건 · 바탕 · 연출 */
  layer?: string;
  /** 나라 판본 샷 id(참고용) */
  shotId?: string;
  /** 시작(초). 있으면 컴포지션 fps로 다시 프레임을 잡는다 — 트랙 fps와 컴포지션 fps가 달라도 밀리지 않는다 */
  atSec?: number;
  /** 길이(초) */
  durSec?: number;
  /** 페이드 인(초) */
  fadeInSec?: number;
  /** 페이드 아웃(초) */
  fadeOutSec?: number;
};

export type SfxDuckRange = {
  fromFrame: number;
  toFrame: number;
  /** 이 구간에서 낮출 깊이(dB). 기본은 컴포넌트의 duckDb */
  duckDb?: number;
};

/** 말 구간 앞뒤로 덕킹이 들어가고 빠지는 프레임 수(30fps 기준 약 0.13초 — 다른 fps에서는 비례로 보정한다) */
const DUCK_RAMP = 4;

/** sourceFps를 넘기지 않았을 때 옛 프레임 전용 트랙의 fps(sfx_사전.mjs 리모션변환 기본값) */
export const DEFAULT_SOURCE_FPS = 30;

/**
 * 큐를 지금 컴포지션 fps의 프레임으로 바꾼다.
 * atSec가 있으면 초에서 바로 잡고, 없으면 트랙 fps(sourceFps)에서 비례로 옮긴다(sourceFps가 없으면 그대로).
 */
export const cueFramesAt = (cue: SfxCueItem, fps: number, sourceFps?: number): SfxCueItem => {
  const scale = (frames: number | undefined): number | undefined =>
    frames == null ? frames : sourceFps && sourceFps > 0 ? Math.round((frames * fps) / sourceFps) : frames;
  const fromSec = (sec: number | undefined, fallback: number | undefined): number | undefined =>
    sec != null && Number.isFinite(sec) ? Math.round(sec * fps) : scale(fallback);
  if (cue.atSec != null && Number.isFinite(cue.atSec)) {
    return {
      ...cue,
      fromFrame: Math.round(cue.atSec * fps),
      durationFrames: Math.max(1, fromSec(cue.durSec, cue.durationFrames) ?? 1),
      fadeInFrames: fromSec(cue.fadeInSec, cue.fadeInFrames),
      fadeOutFrames: fromSec(cue.fadeOutSec, cue.fadeOutFrames),
    };
  }
  return {
    ...cue,
    fromFrame: scale(cue.fromFrame) ?? 0,
    durationFrames: Math.max(1, scale(cue.durationFrames) ?? 1),
    fadeInFrames: scale(cue.fadeInFrames),
    fadeOutFrames: scale(cue.fadeOutFrames),
  };
};

const dbToGain = (db: number): number => Math.pow(10, -Math.abs(db) / 20);

/** 절대 프레임 f에서 덕킹 배율 — 겹친 구간이 있으면 가장 깊은 쪽을 쓴다 */
const duckGainAt = (f: number, ranges: SfxDuckRange[], defaultDb: number, ramp: number): number => {
  let gain = 1;
  for (const r of ranges) {
    if (r.toFrame <= r.fromFrame) continue;
    const target = dbToGain(r.duckDb ?? defaultDb);
    const p = interpolate(f, [r.fromFrame - ramp, r.fromFrame, r.toFrame, r.toFrame + ramp], [0, 1, 1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    gain = Math.min(gain, 1 - p * (1 - target));
  }
  return gain;
};

/** 큐 한 칸의 페이드 배율 — 큐 안 프레임 f(0부터) 기준 */
const fadeGainAt = (f: number, cue: SfxCueItem): number => {
  const d = Math.max(1, cue.durationFrames);
  const fi = Math.max(0, Math.min(cue.fadeInFrames ?? 0, d));
  const fo = Math.max(0, Math.min(cue.fadeOutFrames ?? 0, d - fi));
  const inGain = fi > 0 ? interpolate(f, [0, fi], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  const outGain = fo > 0 ? interpolate(f, [d - fo, d], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  return inGain * outGain;
};

/**
 * 효과음 트랙. 컴포지션 맨 위(또는 편 전체를 덮는 Sequence 안)에 한 번 놓는다.
 * - cues: sfx_트랙.json의 events
 * - masterVolume: 효과음 전체 크기(기본 1)
 * - duckRanges: 말이 나오는 절대 프레임 구간. 그 동안 효과음만 낮춘다
 * - duckDb: 덕킹 기본 깊이(기본 7dB, 6~8dB 권장)
 * - sourceFps: 트랙 JSON의 fps(track.fps). atSec가 없는 옛 트랙을 다른 fps 컴포지션에 얹을 때 프레임을 비례로 옮긴다.
 *   넘기지 않으면 DEFAULT_SOURCE_FPS(30)로 본다 — 리모션변환의 기본 fps가 30이라, 30fps 옛 트랙이 60fps에서도 같은 초에 울린다.
 *   24fps 등 다른 fps로 만든 옛 트랙은 반드시 sourceFps={track.fps}를 넘긴다.
 *   예) <SfxTrack cues={track.events} sourceFps={track.fps} />
 */
export const SfxTrack: React.FC<{
  cues: SfxCueItem[];
  masterVolume?: number;
  duckRanges?: SfxDuckRange[];
  duckDb?: number;
  sourceFps?: number;
}> = ({ cues, masterVolume = 1, duckRanges = [], duckDb = 7, sourceFps = DEFAULT_SOURCE_FPS }) => {
  const { durationInFrames, fps } = useVideoConfig();
  const ramp = Math.max(1, Math.round((DUCK_RAMP * fps) / 30));
  return (
    <>
      {cues
        .map((raw) => cueFramesAt(raw, fps, sourceFps))
        .filter((cue) => cue.durationFrames > 0 && cue.fromFrame >= 0 && cue.fromFrame < durationInFrames)
        .map((cue) => {
          const frames = Math.max(1, Math.min(cue.durationFrames, durationInFrames - cue.fromFrame));
          const clipped: SfxCueItem = { ...cue, durationFrames: frames };
          return (
            <Sequence key={cue.id} from={cue.fromFrame} durationInFrames={frames} name={`효과음 ${cue.id}`} layout="none">
              <Audio
                src={staticFile(cue.src)}
                volume={(f) => Math.max(0, cue.volume * masterVolume * fadeGainAt(f, clipped) * duckGainAt(cue.fromFrame + f, duckRanges, duckDb, ramp))}
              />
            </Sequence>
          );
        })}
    </>
  );
};
