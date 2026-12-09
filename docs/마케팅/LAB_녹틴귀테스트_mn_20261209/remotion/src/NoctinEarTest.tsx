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

const EDITORIAL_SHADOW = '0 2px 14px rgba(10, 8, 16, 0.96), 0 6px 32px rgba(10, 8, 16, 0.84)';
const SUBTLE_SHADOW = '0 2px 10px rgba(6, 8, 14, 0.98), 0 0 18px rgba(6, 8, 14, 0.92), 0 4px 24px rgba(6, 8, 14, 0.85)';
const HEADER_STROKE: React.CSSProperties = {
  WebkitTextStroke: '3px rgba(8, 10, 16, 0.92)',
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
  const microScale = cut.noFadeIn ? 1.01 : interpolate(f, [0, cut.frames], [1, 1.016], clamp);

  const koFontSize = cut.korean && cut.korean.length > 13 ? 54 : cut.korean && cut.korean.length > 10 ? 58 : 62;

  return (
    <AbsoluteFill>
      {/* 상단 소프트 비네트 */}
      {cut.kind !== 'outro' && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: 560,
            background:
              'linear-gradient(to bottom, rgba(10, 12, 20, 0.88) 0%, rgba(10, 12, 20, 0.68) 54%, rgba(10, 12, 20, 0) 100%)',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* 아웃트로 상단 은은한 스크림: 노을 루프탑 유리 천장 위 순백 NOCTIN 벡터 워드마크 대비 확보 */}
      {cut.kind === 'outro' && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: 440,
            background: 'linear-gradient(to bottom, rgba(8, 10, 18, 0.62) 0%, rgba(8, 10, 18, 0) 100%)',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* 하단 에디토리얼 스크림 — lesson 컷은 밝은 의상 위 고대비 유지, hook/outro 컷은 맑은 한남 트래버틴 주광 살림 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: cut.kind === 'lesson' ? 920 : 680,
          background:
            cut.kind === 'lesson'
              ? 'linear-gradient(to top, rgba(8, 10, 18, 0.96) 0%, rgba(8, 10, 18, 0.84) 48%, rgba(8, 10, 18, 0.42) 76%, rgba(8, 10, 18, 0) 100%)'
              : 'linear-gradient(to top, rgba(10, 12, 20, 0.78) 0%, rgba(10, 12, 20, 0.40) 56%, rgba(10, 12, 20, 0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 상단 에디토리얼 크레딧 */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 82,
            top: 290,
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
          <span style={{ width: 1.5, height: 22, background: 'rgba(96, 165, 250, 0.92)' }} />
          <span
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: 4.0,
              color: '#93C5FD',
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
              left: 82,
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
              right: 184,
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
                fontSize: 24,
                letterSpacing: 2.0,
                color: '#F8FAFC',
                textShadow: SUBTLE_SHADOW,
                lineHeight: 1,
                ...HEADER_STROKE,
              }}
            >
              СОРИЛ {cut.stepNum}/4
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

      {/* 하단 에디토리얼 타이포 — 좌우 x: 68..898px (< 920px), 전 컷 하단 끝 y <= 1405px (1428px 안전선 엄수) */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 68,
            width: 830,
            top: 1208,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 12,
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
                fontSize: i === 0 ? 50 : 35,
                lineHeight: 1.22,
                color: i === 0 ? '#FFFFFF' : '#93C5FD',
                letterSpacing: -0.3,
                textShadow: EDITORIAL_SHADOW,
                ...HEADER_STROKE,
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
            width: 830,
            top: 1155,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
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
              ...HEADER_STROKE,
            }}
          >
            {cut.korean}
          </div>
          {cut.pron && (
            <div
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 700,
                fontSize: 28,
                lineHeight: 1.2,
                color: cut.accent,
                letterSpacing: 0.3,
                textShadow: EDITORIAL_SHADOW,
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
                fontSize: line.length > 28 ? 34 : 39,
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
            width: 830,
            top: 1145,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 31,
              letterSpacing: 0.2,
              color: '#F8FAFC',
              textShadow: EDITORIAL_SHADOW,
              display: 'grid',
              gridTemplateColumns: 'auto auto',
              columnGap: 36,
              rowGap: 6,
              justifyContent: 'center',
              marginBottom: 4,
            }}
          >
            <span><span style={{ color: '#60A5FA', fontFamily: FONT_MONO }}>1</span> 커요 / 꺼요</span>
            <span><span style={{ color: '#FBBF24', fontFamily: FONT_MONO }}>2</span> 자요 / 짜요</span>
            <span><span style={{ color: '#34D399', fontFamily: FONT_MONO }}>3</span> 달 / 딸</span>
            <span><span style={{ color: '#A78BFA', fontFamily: FONT_MONO }}>4</span> 발 / 팔</span>
          </div>
          {cut.lines.map((line, i) => (
            <div
              key={i}
              data-synk-line={`outro-${i}`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: i === 0 ? 35 : 32,
                lineHeight: 1.2,
                color: i === 0 ? '#FFFFFF' : '#93C5FD',
                letterSpacing: -0.2,
                textShadow: EDITORIAL_SHADOW,
                ...HEADER_STROKE,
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

      {/* 컷 전환 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.18 : 0.22} />
      ) : null}
    </AbsoluteFill>
  );
};

export const NoctinEarTest: React.FC = () => {
  const c06a = CUTS.find((c) => c.id === 'C06a') || CUTS[CUTS.length - 1];

  return (
    <AbsoluteFill style={{ backgroundColor: '#111318' }}>
      <FontStyle />
      {/* AE 2027 48fps 16bpc 분할 ai직결 + 무광 흑요석 벡터 NOCTIN 워드마크 마스터 */}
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

      {/* NOCTIN 세련된 리드미컬 BGM 연속 루프 — 끊김 0초 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 16], [0.45, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 36, TOTAL_FRAMES], [1, 0], clamp);
          return 0.28 * fadeIn * fadeOut;
        }}
      />

      {/* 마지막 엔딩 NOCTIN 워드마크 등장 차임 */}
      {c06a ? (
        <Sequence from={c06a.startFrame + 8} durationInFrames={120}>
          <Audio src={staticFile('sfx/chime.wav')} volume={0.22} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
