import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import cutsData from './cuts.json';

export const FPS = 24;

export interface SubBeat {
  startSec: number;
  endSec: number;
  text: string;
  highlight?: string;
}

export interface CutItem {
  id: string;
  file: string;
  frames: number;
  videoFrames?: number;
  holdImage?: string;
  member: string;
  role: string;
  lines: string[];
  beats?: SubBeat[];
  accent: string;
  sfx?: string;
}

export const CUTS: CutItem[] = cutsData as CutItem[];
export const TOTAL_FRAMES = CUTS.reduce((sum, c) => sum + c.frames, 0);

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_SERIF = "'NotoSerifRivet', 'SUITRivet', serif";
const FONT_SANS = "'SUITRivet', 'InterTightRivet', 'Segoe UI', sans-serif";
const FONT_DISP = "'InterTightRivet', 'SUITRivet', sans-serif";

const FontStyle: React.FC = () => (
  <style>{`
    @font-face {
      font-family: 'NotoSerifRivet';
      src: url('${staticFile('fonts/NotoSerifKR-300.woff2')}') format('woff2');
      font-weight: 300 700;
      font-style: normal;
    }
    @font-face {
      font-family: 'InterTightRivet';
      src: url('${staticFile('fonts/InterTight-Bold.ttf')}') format('truetype');
      font-weight: 700 900;
      font-style: normal;
    }
    @font-face {
      font-family: 'SUITRivet';
      src: url('${staticFile('fonts/SUIT-Variable.woff2')}') format('woff2');
      font-weight: 100 900;
      font-style: normal;
    }
  `}</style>
);

const renderHighlightedText = (text: string, highlight?: string) => {
  if (!highlight) return text;
  const idx = text.indexOf(highlight);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span style={{ color: '#FF6B7D', fontWeight: 800 }}>{highlight}</span>
      {text.slice(idx + highlight.length)}
    </>
  );
};

const CutScene: React.FC<{ cut: CutItem; index: number }> = ({ cut, index }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = f / fps;
  const liveFrames = cut.videoFrames ?? cut.frames;
  const inHold = Boolean(cut.holdImage && f >= liveFrames);
  const holdLen = Math.max(1, cut.frames - liveFrames);
  const holdScale = inHold
    ? interpolate(f - liveFrames, [0, holdLen], [1.0, 1.028], clamp)
    : 1.0;

  const activeBeat = cut.beats
    ? cut.beats.find((b) => tSec >= b.startSec && tSec <= b.endSec)
    : { startSec: 0, endSec: cut.frames / fps, text: cut.lines.join(' ') };

  // 2프레임(0.08초) 단호한 컷 인/아웃 — 중간 프레임에서 회색으로 바래는 잔상 제거
  const beatOpacity = activeBeat
    ? interpolate(
        tSec,
        [activeBeat.startSec, activeBeat.startSec + 0.06, Math.max(activeBeat.startSec + 0.07, activeBeat.endSec - 0.05), activeBeat.endSec],
        [0, 1, 1, 0],
        clamp,
      )
    : 0;
  const beatRise = activeBeat
    ? interpolate(tSec, [activeBeat.startSec, activeBeat.startSec + 0.08], [6, 0], clamp)
    : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0D12', overflow: 'hidden' }}>
      {!inHold ? (
        <OffthreadVideo
          src={staticFile(`cuts/${cut.file}`)}
          style={{ width: 1080, height: 1920, objectFit: 'cover' }}
          volume={1.08}
        />
      ) : (
        <Img
          src={staticFile(`cuts/${cut.holdImage}`)}
          style={{
            width: 1080,
            height: 1920,
            objectFit: 'cover',
            transform: `scale(${holdScale})`,
            transformOrigin: '50% 34%',
          }}
        />
      )}

      {/* 하단 먹구름 스크림 제거 — 네 멤버 검은 가죽·데님 의상 디테일 100% 보존, 가장자리만 극미세 비네팅 */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse 92% 92% at 50% 44%, rgba(0,0,0,0) 68%, rgba(6,8,12,0.16) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 상자·검은 띠·구석 딱지 없는 넓은 자간 에디토리얼 명조 말자막 (얼굴·손 모두 비켜 y=1580px, 외톨이 줄바꿈·마침표 0, 2프레임 단호한 컷 전환) */}
      {activeBeat ? (
        <div
          style={{
            position: 'absolute',
            left: 56,
            width: 968,
            top: 1580,
            display: 'flex',
            justifyContent: 'center',
            textAlign: 'center',
            opacity: beatOpacity,
            transform: `translateY(${beatRise}px)`,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              fontFamily: FONT_SERIF,
              fontWeight: 500,
              fontSize: 42,
              lineHeight: 1.32,
              letterSpacing: '0.055em',
              whiteSpace: 'pre',
              color: '#FAFBFD',
              textShadow: '0 2px 10px rgba(0, 0, 0, 0.85), 0 1px 2px rgba(0, 0, 0, 0.95)',
            }}
          >
            {activeBeat.text}
          </div>
        </div>
      ) : null}

      {/* 컷 전환 및 오프닝 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.32 : 0.28} />
      ) : null}
    </AbsoluteFill>
  );
};

export const RivetTeaser: React.FC = () => {
  let cursor = 0;
  const spans = CUTS.map((cut, index) => {
    const start = cursor;
    cursor += cut.frames;
    return { cut, index, start };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0D12' }}>
      <FontStyle />
      {spans.map(({ cut, index, start }) => (
        <Sequence key={cut.id} from={start} durationInFrames={cut.frames}>
          <CutScene cut={cut} index={index} />
        </Sequence>
      ))}

      {/* 128 BPM 얼터너티브 록 BGM — 말 구간 -10dB 더킹, 마지막 로고 2.58초 구간에 힘 있게 상승 후 끝 페이드아웃 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 6], [0.65, 1], clamp);
          const finaleBoost = interpolate(f, [TOTAL_FRAMES - 66, TOTAL_FRAMES - 50], [0.24, 0.44], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 14, TOTAL_FRAMES], [1, 0], clamp);
          return finaleBoost * fadeIn * fadeOut;
        }}
      />

      {/* 끝 로고(400px 컴팩트 무광 순백 건축형 RIVET 워드마크, 크롬·드롭섀도우 0) — 살아 움직이는 4인 피날레 상단 하늘에 2.62초 안착 */}
      <Sequence from={Math.max(0, TOTAL_FRAMES - 63)} durationInFrames={63}>
        <OfficialRivetEndcard />
        <Audio src={staticFile('sfx/rivet_impact.wav')} volume={0.44} />
      </Sequence>
    </AbsoluteFill>
  );
};

const OfficialRivetEndcard: React.FC = () => {
  const f = useCurrentFrame();
  const opacity = interpolate(f, [0, 4], [0, 1], clamp);
  const scale = interpolate(f, [0, 6], [1.035, 1.0], clamp);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity, transform: `scale(${scale})`, transformOrigin: '540px 338px' }}>
      <Img src={staticFile('rivet_endcard.png')} style={{ width: 1080, height: 1920, objectFit: 'cover' }} />
    </AbsoluteFill>
  );
};
