import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import cutsData from './cuts.json';

export const FPS = 24;

export interface SubBeat {
  startSec: number;
  endSec: number;
  text: string;
}

export interface CutItem {
  id: string;
  file: string;
  frames: number;
  member: string;
  role: string;
  lines: string[];
  beats?: SubBeat[];
  sfx?: string;
}

export const CUTS: CutItem[] = cutsData as CutItem[];
export const TOTAL_FRAMES = CUTS.reduce((sum, c) => sum + c.frames, 0);

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_SERIF = "'NotoSerifNoctin', 'SUITNoctin', serif";

const FontStyle: React.FC = () => (
  <style>{`
    @font-face {
      font-family: 'NotoSerifNoctin';
      src: url('${staticFile('fonts/NotoSerifKR-300.woff2')}') format('woff2');
      font-weight: 300 700;
      font-style: normal;
    }
    @font-face {
      font-family: 'SUITNoctin';
      src: url('${staticFile('fonts/SUIT-Variable.woff2')}') format('woff2');
      font-weight: 100 900;
      font-style: normal;
    }
  `}</style>
);

const CutScene: React.FC<{ cut: CutItem; index: number }> = ({ cut, index }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = f / fps;

  const activeBeat = cut.beats
    ? cut.beats.find((b) => tSec >= b.startSec && tSec <= b.endSec)
    : undefined;

  // 2프레임 단호한 컷 인/아웃 — 중간 프레임에서 회색으로 바래는 잔상 제거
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
    <AbsoluteFill style={{ backgroundColor: '#07090F', overflow: 'hidden' }}>
      <OffthreadVideo
        src={staticFile(`cuts/${cut.file}`)}
        style={{ width: 1080, height: 1920, objectFit: 'cover' }}
        volume={1.08}
      />

      {/* 하단 먹구름 스크림 제거 — 네 멤버 검은 가죽·네이비 울 코트·화이트 셔츠 디테일 100% 보존, 가장자리 극미세 비네팅만 */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse 92% 92% at 50% 44%, rgba(0,0,0,0) 68%, rgba(5,7,12,0.16) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 상자·배지·마침표 없는 넓은 자간 에디토리얼 명조 말자막 (얼굴·손 비켜 y=1580px, 외톨이 줄바꿈 0) */}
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
              fontSize: 40,
              lineHeight: 1.32,
              letterSpacing: '0.05em',
              whiteSpace: 'pre',
              color: '#F6F8FC',
              textShadow: '0 2px 10px rgba(0, 0, 0, 0.88), 0 1px 2px rgba(0, 0, 0, 0.96)',
            }}
          >
            {activeBeat.text}
          </div>
        </div>
      ) : null}

      {/* 컷 전환 및 오프닝 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.34 : 0.28} />
      ) : null}
    </AbsoluteFill>
  );
};

export const NoctinTeaser: React.FC = () => {
  let cursor = 0;
  const spans = CUTS.map((cut, index) => {
    const start = cursor;
    cursor += cut.frames;
    return { cut, index, start };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#07090F' }}>
      <FontStyle />
      {spans.map(({ cut, index, start }) => (
        <Sequence key={cut.id} from={start} durationInFrames={cut.frames}>
          <CutScene cut={cut} index={index} />
        </Sequence>
      ))}

      {/* 118 BPM 다크 시크 신스 R&B BGM — 말 구간 자동 더킹, 마지막 NOCTIN 워드마크 2.65초 상승 후 페이드아웃 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 6], [0.65, 1], clamp);
          const finaleBoost = interpolate(f, [TOTAL_FRAMES - 68, TOTAL_FRAMES - 50], [0.24, 0.44], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 14, TOTAL_FRAMES], [1, 0], clamp);
          return finaleBoost * fadeIn * fadeOut;
        }}
      />

      {/* 끝 로고(430px 무광 달빛 순백 건축형 NOCTIN 워드마크, 크롬·드롭섀도우 0) — 살아 움직이는 4인 피날레 상단 깊은 코발트 하늘에 2.71초 안착 */}
      <Sequence from={Math.max(0, TOTAL_FRAMES - 65)} durationInFrames={65}>
        <OfficialNoctinEndcard />
        <Audio src={staticFile('sfx/noctin_impact.wav')} volume={0.46} />
      </Sequence>
    </AbsoluteFill>
  );
};

const OfficialNoctinEndcard: React.FC = () => {
  const f = useCurrentFrame();
  const opacity = interpolate(f, [0, 4], [0, 1], clamp);
  const scale = interpolate(f, [0, 6], [1.035, 1.0], clamp);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity, transform: `scale(${scale})`, transformOrigin: '540px 320px' }}>
      <Img src={staticFile('noctin_endcard.png')} style={{ width: 1080, height: 1920, objectFit: 'cover' }} />
    </AbsoluteFill>
  );
};
