import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import cutsData from './cuts.json';

export const FPS = 24;

export interface CutItem {
  id: string;
  file: string;
  frames: number;
  member: string;
  role: string;
  lines: string[];
  accent: string;
  sfx?: string;
}

export const CUTS: CutItem[] = cutsData as CutItem[];
export const TOTAL_FRAMES = CUTS.reduce((sum, c) => sum + c.frames, 0);

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_FAMILY = "'InterTightMN', 'SUITMN', 'Segoe UI', sans-serif";

const FontStyle: React.FC = () => (
  <style>{`
    @font-face {
      font-family: 'InterTightMN';
      src: url('${staticFile('fonts/InterTight-Bold.ttf')}') format('truetype');
      font-weight: 700 900;
      font-style: normal;
    }
    @font-face {
      font-family: 'SUITMN';
      src: url('${staticFile('fonts/SUIT-Variable.woff2')}') format('woff2');
      font-weight: 100 900;
      font-style: normal;
    }
  `}</style>
);

const CutScene: React.FC<{ cut: CutItem; index: number }> = ({ cut, index }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 16, stiffness: 220, mass: 0.6 } });
  const subOpacity = interpolate(f, [0, 5, cut.frames - 5, cut.frames], [0, 1, 1, 0.85], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0E1117' }}>
      <OffthreadVideo
        src={staticFile(`cuts/${cut.file}`)}
        style={{ width: 1080, height: 1920, objectFit: 'cover' }}
        volume={1.08}
      />

      {/* 상단 멤버 배지 — 안전선(x>=84, y>=282) + 짙은 불투명 네이비 배지(밝은 창가에서도 흰 글자 대비 100%) */}
      <div
        style={{
          position: 'absolute',
          left: 84,
          top: 284,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 14,
          padding: '13px 28px 14px',
          borderRadius: 999,
          background: 'rgba(10, 14, 24, 0.92)',
          border: '2px solid rgba(255, 255, 255, 0.34)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
          transform: `translateY(${(1 - enter) * -12}px) scale(${0.92 + 0.08 * enter})`,
          opacity: interpolate(enter, [0, 0.5], [0, 1], clamp),
        }}
      >
        <span
          style={{
            width: 14,
            height: 14,
            transform: 'rotate(45deg)',
            background: cut.accent,
            borderRadius: 2,
            boxShadow: `0 0 10px ${cut.accent}`,
          }}
        />
        <span
          style={{
            fontFamily: FONT_FAMILY,
            fontWeight: 800,
            fontSize: 30,
            letterSpacing: 1.5,
            color: '#FFFFFF',
            lineHeight: 1,
          }}
        >
          {cut.member}
        </span>
        <span
          style={{
            fontFamily: FONT_FAMILY,
            fontWeight: 700,
            fontSize: 24,
            color: '#CBD5E1',
            lineHeight: 1,
          }}
        >
          {cut.role}
        </span>
      </div>

      {/* 자막 박스 — C01~C04는 하단(1218px), 4인 하단 프레임인 C05는 인물 위 여백(500px)에 배치해 얼굴·손인사 가림 0 */}
      <div
        style={{
          position: 'absolute',
          left: 68,
          width: 824,
          top: cut.id === 'C05' ? 500 : cut.id === 'C01' ? 1248 : 1218,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: subOpacity,
          transform: `translateY(${(1 - enter) * 14}px)`,
        }}
      >
        <div
          style={{
            background: 'rgba(10, 14, 24, 0.86)',
            border: '2px solid rgba(255, 255, 255, 0.24)',
            borderRadius: 26,
            padding: '20px 26px 22px',
            boxShadow: '0 14px 32px rgba(0, 0, 0, 0.35)',
            maxWidth: 824,
            textAlign: 'center',
          }}
        >
          {cut.lines.map((line, i) => (
            <div
              key={i}
              style={{
                fontFamily: FONT_FAMILY,
                fontWeight: 800,
                fontSize: line.length > 42 ? 31 : line.length > 36 ? 34 : i === 0 ? 41 : 43,
                lineHeight: 1.28,
                color: i === cut.lines.length - 1 && index === CUTS.length - 1 ? '#93C5FD' : '#FFFFFF',
                letterSpacing: -0.2,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      </div>

      {/* 컷 전환 및 강조 CC0 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.22 : 0.26} />
      ) : null}
    </AbsoluteFill>
  );
};

export const BoygroupIntro: React.FC = () => {
  let cursor = 0;
  const spans = CUTS.map((cut, index) => {
    const start = cursor;
    cursor += cut.frames;
    return { cut, index, start };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#0E1117' }}>
      <FontStyle />
      {spans.map(({ cut, index, start }) => (
        <Sequence key={cut.id} from={start} durationInFrames={cut.frames}>
          <CutScene cut={cut} index={index} />
        </Sequence>
      ))}

      {/* 밝은 더킹 BGM — 목소리 대비 약 -10dB 균형 유지, 끝 부드러운 페이드아웃 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 10], [0.5, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 20, TOTAL_FRAMES], [1, 0], clamp);
          return 0.26 * fadeIn * fadeOut;
        }}
      />

      {/* 마지막 엔딩 오팔 엠블럼 등장 박자 차임 */}
      <Sequence from={Math.max(0, TOTAL_FRAMES - 52)} durationInFrames={52}>
        <Audio src={staticFile('sfx/chime.wav')} volume={0.22} />
      </Sequence>
    </AbsoluteFill>
  );
};
