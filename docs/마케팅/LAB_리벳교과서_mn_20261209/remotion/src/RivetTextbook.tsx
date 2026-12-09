import React from 'react';
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import cutsData from './cuts.json';

export const FPS = 48;

export interface CutItem {
  id: string;
  kind: 'hook' | 'lesson' | 'outro';
  startFrame: number;
  frames: number;
  member: string;
  role: string;
  stepNum?: number;
  textbook?: string;
  korean?: string;
  pron?: string;
  noFadeIn?: boolean;
  noFadeOut?: boolean;
  lines: string[];
  accent: string;
  voiceFile: string;
  sfx?: string;
}

export const CUTS: CutItem[] = cutsData as CutItem[];
export const TOTAL_FRAMES = CUTS.reduce((sum, c) => sum + c.frames, 0);

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_KR_SERIF = "'NotoSerifKRMN', 'SUITMN', serif";
const FONT_SANS = "'InterTightMN', 'SUITMN', sans-serif";
const FONT_MONO = "'DMMonoMN', 'InterTightMN', monospace";

const EDITORIAL_SHADOW = '0 2px 14px rgba(6, 10, 14, 0.96), 0 6px 32px rgba(6, 10, 14, 0.86)';
const SUBTLE_SHADOW = '0 2px 10px rgba(6, 10, 14, 0.98), 0 0 18px rgba(6, 10, 14, 0.92), 0 4px 24px rgba(6, 10, 14, 0.86)';
const HEADER_STROKE: React.CSSProperties = {
  WebkitTextStroke: '3px rgba(6, 10, 14, 0.92)',
  paintOrder: 'stroke fill',
};
const BODY_STROKE: React.CSSProperties = {
  WebkitTextStroke: '3.5px rgba(6, 10, 14, 0.95)',
  paintOrder: 'stroke fill',
};

const FontStyle: React.FC = () => (
  <style>{`
    @font-face {
      font-family: 'NotoSerifKRMN';
      src: url('${staticFile('fonts/NotoSerifKR-VF.ttf')}') format('truetype');
      font-weight: 200 900;
      font-style: normal;
    }
    @font-face {
      font-family: 'InterTightMN';
      src: url('${staticFile('fonts/InterTight-Bold.ttf')}') format('truetype');
      font-weight: 700 900;
      font-style: normal;
    }
    @font-face {
      font-family: 'InterTightMN';
      src: url('${staticFile('fonts/InterTight-SemiBold.ttf')}') format('truetype');
      font-weight: 600;
      font-style: normal;
    }
    @font-face {
      font-family: 'InterTightMN';
      src: url('${staticFile('fonts/InterTight-Medium.ttf')}') format('truetype');
      font-weight: 400 500;
      font-style: normal;
    }
    @font-face {
      font-family: 'SUITMN';
      src: url('${staticFile('fonts/SUIT-Variable.woff2')}') format('woff2');
      font-weight: 100 900;
      font-style: normal;
    }
    @font-face {
      font-family: 'DMMonoMN';
      src: url('${staticFile('fonts/DMMono-Medium.ttf')}') format('truetype');
      font-weight: 500;
      font-style: normal;
    }
  `}</style>
);

const CutOverlay: React.FC<{ cut: CutItem; index: number }> = ({ cut, index }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = cut.noFadeIn ? 1 : spring({ frame: f, fps, config: { damping: 20, stiffness: 195, mass: 0.7 } });
  const subEnter = cut.noFadeIn ? 1 : spring({ frame: Math.max(0, f - 7), fps, config: { damping: 20, stiffness: 180, mass: 0.75 } });
  const fadeIn = cut.noFadeIn ? 1 : interpolate(f, [0, 10], [0, 1], clamp);
  const exitOpacity = cut.noFadeOut ? 1 : interpolate(f, [cut.frames - 10, cut.frames], [1, 0], clamp);
  const opacity = fadeIn * exitOpacity;
  const subOpacity = (cut.noFadeIn ? 1 : interpolate(f, [6, 16], [0, 1], clamp)) * exitOpacity;
  const lineWidth = cut.noFadeIn ? 64 : interpolate(enter, [0, 1], [0, 64], clamp);
  const microScale = cut.noFadeIn ? 1.01 : interpolate(f, [0, cut.frames], [1, 1.014], clamp);

  const koFontSize = cut.korean && cut.korean.length > 10 ? 54 : cut.korean && cut.korean.length > 8 ? 58 : 64;

  return (
    <AbsoluteFill>
      {/* 상단 소프트 비네트 (C06은 어두운 스튜디오 벽 위 순백 벡터 RIVET 워드마크 선명도를 위해 생략) */}
      {cut.kind !== 'outro' && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: 520,
            background:
              'linear-gradient(to bottom, rgba(7, 13, 18, 0.84) 0%, rgba(7, 13, 18, 0.56) 54%, rgba(7, 13, 18, 0) 100%)',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* 하단 에디토리얼 스크림 — 스튜디오 야간 조명 위 흰 한글·몽골어 12:1 이상 선명 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 920,
          background:
            'linear-gradient(to top, rgba(7, 13, 18, 0.96) 0%, rgba(7, 13, 18, 0.84) 52%, rgba(7, 13, 18, 0.44) 76%, rgba(7, 13, 18, 0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 상단 에디토리얼 크레딧 (우측 안전선 x <= 875px < 920px 엄수) */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 78,
            top: 288,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            opacity,
            transform: `translateY(${(1 - enter) * -10}px)`,
          }}
        >
          <span
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 28,
              letterSpacing: 5.5,
              color: '#FFFFFF',
              textShadow: SUBTLE_SHADOW,
              ...HEADER_STROKE,
            }}
          >
            {cut.member}
          </span>
          <span style={{ width: 1.5, height: 22, background: 'rgba(251, 191, 36, 0.92)' }} />
          <span
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: 4.0,
              color: '#FDE68A',
              textShadow: SUBTLE_SHADOW,
            }}
          >
            {cut.role}
          </span>
        </div>
      )}

      {cut.kind === 'lesson' && cut.stepNum && (
        <>
          <div
            style={{
              position: 'absolute',
              left: 78,
              top: 284,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 8,
              opacity,
              transform: `translateY(${(1 - enter) * -10}px)`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontWeight: 500,
                  fontSize: 34,
                  letterSpacing: 1,
                  color: cut.accent,
                  textShadow: SUBTLE_SHADOW,
                  lineHeight: 1,
                  ...HEADER_STROKE,
                }}
              >
                0{cut.stepNum}
              </span>
              <span
                style={{
                  fontFamily: FONT_SANS,
                  fontWeight: 800,
                  fontSize: 28,
                  letterSpacing: 4.5,
                  color: '#FFFFFF',
                  textShadow: SUBTLE_SHADOW,
                  lineHeight: 1,
                  ...HEADER_STROKE,
                }}
              >
                {cut.member}
              </span>
            </div>
            <div style={{ width: lineWidth, height: 1.5, background: cut.accent }} />
          </div>

          <div
            style={{
              position: 'absolute',
              right: 205,
              top: 292,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 8,
              opacity,
              transform: `translateY(${(1 - enter) * -10}px)`,
            }}
          >
            <span
              style={{
                fontFamily: FONT_MONO,
                fontWeight: 500,
                fontSize: 23,
                letterSpacing: 1.8,
                color: '#F8FAFC',
                textShadow: SUBTLE_SHADOW,
                lineHeight: 1,
                ...HEADER_STROKE,
              }}
            >
              ЯЛГАА {cut.stepNum}/4
            </span>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  style={{
                    width: n === cut.stepNum ? 24 : 9,
                    height: 9,
                    borderRadius: 999,
                    background: n <= cut.stepNum! ? cut.accent : 'rgba(255, 255, 255, 0.34)',
                    boxShadow: n === cut.stepNum ? `0 0 10px ${cut.accent}` : undefined,
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {/* 하단 에디토리얼 타이포 — 좌우 x: 68..884px (< 920px), 하단 y <= 1400px (< 1428px) 엄수 */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 68,
            width: 816,
            top: 1282,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          {cut.lines.map((line, i) => (
            <div
              key={i}
              data-synk-line={`hook-${i}`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: i === 0 ? 46 : 33,
                lineHeight: 1.22,
                color: i === 0 ? '#FFFFFF' : '#FDE68A',
                letterSpacing: -0.3,
                textShadow: EDITORIAL_SHADOW,
                opacity: i === 0 ? 1 : subOpacity,
                transform: i === 0 ? undefined : `translateY(${(1 - subEnter) * 8}px)`,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      )}

      {cut.kind === 'lesson' && (
        <div
          style={{
            position: 'absolute',
            left: 68,
            width: 816,
            top: 1188,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 8,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          {cut.textbook && (
            <div
              data-synk-line={`lesson-${cut.stepNum}-tb`}
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 10,
                fontFamily: FONT_SANS,
                fontWeight: 700,
                fontSize: 27,
                lineHeight: 1.2,
                color: 'rgba(226, 232, 240, 0.92)',
                textShadow: EDITORIAL_SHADOW,
                ...BODY_STROKE,
              }}
            >
              <span style={{ color: '#CBD5E1', fontSize: 23, letterSpacing: 0.4 }}>Сурах бичиг:</span>
              <span style={{ color: '#E2E8F0' }}>{cut.textbook}</span>
              <span style={{ color: cut.accent, fontWeight: 800 }}>→</span>
            </div>
          )}
          <div
            data-synk-line={`lesson-${cut.stepNum}-ko`}
            style={{
              fontFamily: FONT_KR_SERIF,
              fontWeight: 700,
              fontSize: koFontSize,
              lineHeight: 1.12,
              color: '#FFFFFF',
              letterSpacing: -0.8,
              textShadow: EDITORIAL_SHADOW,
              ...BODY_STROKE,
            }}
          >
            {cut.korean}
          </div>
          {cut.pron && (
            <div
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 700,
                fontSize: 27,
                lineHeight: 1.2,
                color: cut.accent,
                letterSpacing: 0.3,
                textShadow: EDITORIAL_SHADOW,
                ...HEADER_STROKE,
                opacity: subOpacity,
                transform: `translateY(${(1 - subEnter) * 6}px)`,
              }}
            >
              [{cut.pron}]
            </div>
          )}
          {cut.lines.map((line, i) => (
            <div
              key={i}
              data-synk-line={`lesson-${cut.stepNum}-mn`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: line.length > 28 ? 33 : 37,
                lineHeight: 1.22,
                color: '#FFFFFF',
                letterSpacing: -0.1,
                textShadow: EDITORIAL_SHADOW,
                ...HEADER_STROKE,
                opacity: subOpacity,
                transform: `translateY(${(1 - subEnter) * 8}px)`,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      )}

      {cut.kind === 'outro' && (
        <div
          style={{
            position: 'absolute',
            left: 68,
            width: 816,
            top: 1242,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 8,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 27,
              letterSpacing: 0.1,
              color: '#F8FAFC',
              textShadow: EDITORIAL_SHADOW,
              display: 'grid',
              gridTemplateColumns: 'auto auto',
              columnGap: 30,
              rowGap: 4,
              justifyContent: 'center',
              marginBottom: 2,
            }}
          >
            <span><span style={{ color: '#FBBF24', fontFamily: FONT_MONO }}>1</span> 요즘 어때?</span>
            <span><span style={{ color: '#38BDF8', fontFamily: FONT_MONO }}>2</span> 진짜 고마워!</span>
            <span><span style={{ color: '#C4B5FD', fontFamily: FONT_MONO }}>3</span> 어, 맞아 맞아!</span>
            <span><span style={{ color: '#FDA4AF', fontFamily: FONT_MONO }}>4</span> 조심해서 가!</span>
          </div>
          {cut.lines.map((line, i) => (
            <div
              key={i}
              data-synk-line={`outro-${i}`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: i === 0 ? 31 : 29,
                lineHeight: 1.18,
                color: i === 0 ? '#FFFFFF' : '#FDE68A',
                letterSpacing: -0.2,
                textShadow: EDITORIAL_SHADOW,
                opacity: subOpacity,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      )}

      {/* 원본 발화 싱크 마스터 보컬 WAV */}
      <Audio src={staticFile(`vo/${cut.voiceFile}`)} volume={1.08} />

      {/* 컷 전환 RIVET 록 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.18 : 0.22} />
      ) : null}
    </AbsoluteFill>
  );
};

export const RivetTextbook: React.FC = () => {
  const c06a = CUTS.find((c) => c.id === 'C06a') || CUTS[CUTS.length - 1];

  return (
    <AbsoluteFill style={{ backgroundColor: '#0E171D' }}>
      <FontStyle />
      {/* AE 2027 48fps Pixel Motion Optical Flow + 16bpc 등급 + 순백 무광 벡터 RIVET 워드마크 마스터 */}
      <OffthreadVideo
        src={staticFile('ae48_master.mp4')}
        style={{ width: 1080, height: 1920, objectFit: 'cover' }}
        muted
      />

      {CUTS.map((cut, index) => (
        <Sequence key={cut.id} from={cut.startFrame} durationInFrames={cut.frames}>
          <CutOverlay cut={cut} index={index} />
        </Sequence>
      ))}

      {/* 공식 RIVET 128 BPM 얼터너티브 록 30.5초 연속 루프 BGM — 끊김 0초 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 16], [0.45, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 36, TOTAL_FRAMES], [1, 0], clamp);
          return 0.22 * fadeIn * fadeOut;
        }}
      />

      {/* 마지막 엔딩 RIVET 워드마크 등장 리벳 임팩트 */}
      {c06a ? (
        <Sequence from={c06a.startFrame + 8} durationInFrames={120}>
          <Audio src={staticFile('sfx/rivet_impact.wav')} volume={0.22} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
