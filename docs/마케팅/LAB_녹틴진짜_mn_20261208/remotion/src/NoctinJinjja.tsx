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
  subHint?: string;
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

const EDITORIAL_SHADOW = '0 2px 14px rgba(4, 8, 20, 0.94), 0 6px 32px rgba(4, 8, 20, 0.76)';
const SUBTLE_SHADOW = '0 2px 12px rgba(4, 8, 20, 0.94), 0 4px 24px rgba(4, 8, 20, 0.72)';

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

  const enter = spring({ frame: f, fps, config: { damping: 20, stiffness: 195, mass: 0.7 } });
  const subEnter = spring({ frame: Math.max(0, f - 7), fps, config: { damping: 20, stiffness: 180, mass: 0.75 } });
  const exitOpacity = interpolate(f, [cut.frames - 10, cut.frames], [1, 0], clamp);
  const fadeIn = interpolate(f, [0, 10], [0, 1], clamp);
  const opacity = fadeIn * exitOpacity;
  const subOpacity = interpolate(f, [6, 16], [0, 1], clamp) * exitOpacity;
  const lineWidth = interpolate(enter, [0, 1], [0, 64], clamp);
  const microScale = interpolate(f, [0, cut.frames], [1, 1.02], clamp);

  return (
    <AbsoluteFill>
      {/* 상단 소프트 비네트 — 검은 알약 상자 없이 크레딧 가독성 확보 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: 440,
          background:
            'linear-gradient(to bottom, rgba(4, 7, 16, 0.78) 0%, rgba(4, 7, 16, 0.44) 56%, rgba(4, 7, 16, 0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 하단 소프트 그라디언트 스크림 — 박스 없는 에디토리얼 타이포 대비 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 820,
          background:
            'linear-gradient(to top, rgba(4, 7, 16, 0.90) 0%, rgba(4, 7, 16, 0.62) 48%, rgba(4, 7, 16, 0.16) 78%, rgba(4, 7, 16, 0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* 상단 에디토리얼 크레딧 (C06은 AE 순수 벡터 NOCTIN 워드마크 단독 노출을 위해 생략) */}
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
              color: '#F8FAFC',
              textShadow: SUBTLE_SHADOW,
            }}
          >
            {cut.member}
          </span>
          <span style={{ width: 1.5, height: 22, background: 'rgba(147, 197, 253, 0.78)' }} />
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
              right: 172,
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
                letterSpacing: 2.2,
                color: '#F8FAFC',
                textShadow: SUBTLE_SHADOW,
                lineHeight: 1,
              }}
            >
              УТГА {cut.stepNum}/4
            </span>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  style={{
                    width: n === cut.stepNum ? 24 : 9,
                    height: 9,
                    borderRadius: 999,
                    background: n <= cut.stepNum! ? cut.accent : 'rgba(255, 255, 255, 0.28)',
                    boxShadow: n === cut.stepNum ? `0 0 10px ${cut.accent}` : undefined,
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {/* 하단 박스 없는 에디토리얼 타이포 — 전 컷 하단 끝 y <= 1405px (1428px 안전선 엄수) */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 72,
            width: 834,
            top: 1186,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 16 }}>
            <span
              data-synk-line="hook-ko"
              style={{
                fontFamily: FONT_KR_SERIF,
                fontWeight: 700,
                fontSize: 70,
                lineHeight: 1.1,
                color: '#FFFFFF',
                letterSpacing: -0.8,
                textShadow: EDITORIAL_SHADOW,
              }}
            >
              {cut.korean}
            </span>
            {cut.pron && (
              <span
                style={{
                  fontFamily: FONT_SANS,
                  fontWeight: 700,
                  fontSize: 30,
                  color: '#BAE6FD',
                  letterSpacing: 0.4,
                  textShadow: EDITORIAL_SHADOW,
                }}
              >
                [{cut.pron}]
              </span>
            )}
          </div>
          {cut.lines.map((line, i) => (
            <div
              key={i}
              data-synk-line={`hook-${i}`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: i === 0 ? 41 : 34,
                lineHeight: 1.22,
                color: i === 0 ? '#FFFFFF' : '#93C5FD',
                letterSpacing: -0.2,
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
            left: 72,
            width: 834,
            top: cut.subHint ? 1172 : 1200,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: cut.subHint ? 7 : 10,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          <div
            data-synk-line={`lesson-${cut.stepNum}-ko`}
            style={{
              fontFamily: FONT_KR_SERIF,
              fontWeight: 700,
              fontSize: 72,
              lineHeight: 1.1,
              color: '#FFFFFF',
              letterSpacing: -0.8,
              textShadow: EDITORIAL_SHADOW,
            }}
          >
            {cut.korean}
          </div>
          {cut.pron && (
            <div
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 700,
                fontSize: 30,
                lineHeight: 1.2,
                color: cut.accent,
                letterSpacing: 0.4,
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
                fontSize: 40,
                lineHeight: 1.22,
                color: '#FFFFFF',
                letterSpacing: -0.1,
                textShadow: EDITORIAL_SHADOW,
                opacity: subOpacity,
                transform: `translateY(${(1 - subEnter) * 8}px)`,
              }}
            >
              {line}
            </div>
          ))}
          {cut.subHint && (
            <div
              data-synk-line={`lesson-${cut.stepNum}-hint`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 700,
                fontSize: 25,
                lineHeight: 1.2,
                color: '#E2E8F0',
                textShadow: EDITORIAL_SHADOW,
                opacity: subOpacity,
              }}
            >
              {cut.subHint}
            </div>
          )}
        </div>
      )}

      {cut.kind === 'outro' && (
        <div
          style={{
            position: 'absolute',
            left: 72,
            width: 834,
            top: 1218,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 11,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 27,
              letterSpacing: 0.6,
              color: '#F8FAFC',
              textShadow: EDITORIAL_SHADOW,
              display: 'flex',
              gap: 14,
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'nowrap',
            }}
          >
            <span><span style={{ color: '#CBD5E1', fontFamily: FONT_MONO }}>1</span> 진짜.</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <span><span style={{ color: '#60A5FA', fontFamily: FONT_MONO }}>2</span> 진짜?</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <span><span style={{ color: '#38BDF8', fontFamily: FONT_MONO }}>3</span> 진짜?!</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <span><span style={{ color: '#FDE68A', fontFamily: FONT_MONO }}>4</span> 진짜…</span>
          </div>
          {cut.lines.map((line, i) => (
            <div
              key={i}
              data-synk-line={`outro-${i}`}
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: i === 0 ? 39 : 33,
                lineHeight: 1.22,
                color: i === 0 ? '#FFFFFF' : '#7DD3FC',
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

      {/* 컷 전환 및 강조 CC0 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.22 : 0.24} />
      ) : null}
    </AbsoluteFill>
  );
};

export const NoctinJinjja: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#070B14' }}>
      <FontStyle />
      {/* AE 2027 48fps Pixel Motion Optical Flow + 32bpc 등급 + 순수 벡터 NOCTIN 워드마크 마스터 */}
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

      {/* 다크 신스 R&B 더킹 BGM */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 18], [0.45, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 38, TOTAL_FRAMES], [1, 0], clamp);
          return 0.24 * fadeIn * fadeOut;
        }}
      />

      {/* 마지막 엔딩 NOCTIN 문라이트 실버 워드마크 등장 차임 */}
      <Sequence from={Math.max(0, TOTAL_FRAMES - 108)} durationInFrames={108}>
        <Audio src={staticFile('sfx/chime.wav')} volume={0.22} />
      </Sequence>
    </AbsoluteFill>
  );
};
