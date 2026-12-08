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

export const FPS = 24;

export interface CutItem {
  id: string;
  file: string;
  frames: number;
  member: string;
  role: string;
  stepNum?: number;
  korean?: string;
  pron?: string;
  zoomScale?: number;
  lightPlate?: boolean;
  isCta?: boolean;
  isHeroWave?: boolean;
  lines: string[];
  accent: string;
  sfx?: string;
}

export const CUTS: CutItem[] = cutsData as CutItem[];
export const TOTAL_FRAMES = CUTS.reduce((sum, c) => sum + c.frames, 0);

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_FAMILY = "'InterTightMN', 'SUITMN', 'Segoe UI', sans-serif";
const KO_FONT = "'SUITMN', 'InterTightMN', 'Malgun Gothic', sans-serif";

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
  const pop = spring({ frame: Math.max(0, f - 4), fps, config: { damping: 12, stiffness: 260, mass: 0.55 } });
  const subOpacity = 1;

  const isCta = Boolean(cut.isCta);
  const isHeroWave = Boolean(cut.isHeroWave);
  const isLightPlate = Boolean(cut.lightPlate);
  const isLesson = typeof cut.stepNum === 'number';
  const zoom = cut.zoomScale || 1.0;
  const cardTop = isCta ? 1246 : isLesson ? 1176 : 1226;
  const koFontSize = cut.korean && cut.korean.length > 9 ? 50 : cut.korean && cut.korean.length > 6 ? 56 : 60;

  return (
    <AbsoluteFill style={{ backgroundColor: '#121826', overflow: 'hidden' }}>
      <OffthreadVideo
        src={staticFile(`cuts/${cut.file}`)}
        style={{
          width: 1080,
          height: 1920,
          objectFit: 'cover',
          transform: zoom !== 1 ? `scale(${zoom})` : undefined,
          transformOrigin: isHeroWave ? '50% 42%' : '50% 35%',
          filter: isHeroWave
            ? 'brightness(1.13) contrast(1.03) saturate(1.18) sepia(0.08)'
            : isLightPlate
            ? 'brightness(1.12) contrast(1.03) saturate(1.16) sepia(0.07)'
            : 'brightness(1.06) contrast(1.02) saturate(1.12) sepia(0.04)',
        }}
        volume={1.08}
      />

      {/* RIVET 골든아워 루프탑 전용 상단 웜 실버 광택 (NOCTIN 야간 다크 무대와 시각 톤 완전 분리) */}
      {(isLightPlate || isHeroWave) ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: isHeroWave
              ? 'linear-gradient(180deg, rgba(254, 243, 199, 0.16) 0%, rgba(255, 255, 255, 0) 34%, rgba(251, 113, 133, 0.08) 100%)'
              : 'linear-gradient(180deg, rgba(254, 240, 215, 0.18) 0%, rgba(255, 255, 255, 0) 32%, rgba(15, 23, 42, 0.05) 100%)',
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {/* 상단 멤버 배지 — C01은 브러시드 아이보리 시그니처 필, 솔로 컷은 다크 슬레이트 필, C06은 AE 정본 RIVET 워드마크 전용 */}
      {!isCta ? (
        <div
          style={{
            position: 'absolute',
            left: isLightPlate ? 116 : 84,
            top: 284,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 18,
            padding: isLightPlate ? '22px 44px 23px' : '24px 38px 25px',
            borderRadius: isLightPlate ? 999 : 16,
            background: isLightPlate ? 'rgba(248, 250, 252, 0.94)' : '#000000',
            border: isLightPlate ? '2px solid rgba(251, 113, 133, 0.65)' : '2px solid #000000',
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.38)',
            transform: `translateY(${(1 - enter) * -10}px) scale(${0.94 + 0.06 * enter})`,
            opacity: interpolate(enter, [0, 0.5], [0, 1], clamp),
          }}
        >
          <span
            style={{
              width: 13,
              height: 13,
              transform: 'rotate(45deg)',
              background: cut.accent,
              borderRadius: 2,
            }}
          />
          <span
            style={{
              fontFamily: FONT_FAMILY,
              fontWeight: 800,
              fontSize: 30,
              letterSpacing: 3.0,
              color: isLightPlate ? '#0F172A' : '#F8FAFC',
              textShadow: isLightPlate ? undefined : '0 0 3px #000000',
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
              letterSpacing: 2.2,
              color: isLightPlate ? '#475569' : '#94A3B8',
              lineHeight: 1,
            }}
          >
            {cut.role}
          </span>
        </div>
      ) : null}

      {/* 상단 오른쪽 4단계 응원 진행 게이지(L11: УРАМ n/4) */}
      {isLesson && cut.stepNum ? (
        <div
          style={{
            position: 'absolute',
            left: 552,
            top: 284,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: '22px 30px 23px',
            borderRadius: 16,
            background: '#000000',
            border: `2px solid ${cut.accent}88`,
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.45)',
            transform: `translateY(${(1 - enter) * -10}px)`,
            opacity: interpolate(enter, [0, 0.5], [0, 1], clamp),
          }}
        >
          <span
            style={{
              fontFamily: FONT_FAMILY,
              fontWeight: 800,
              fontSize: 28,
              color: '#FFFFFF',
              letterSpacing: 1.4,
              lineHeight: 1,
            }}
          >
            УРАМ {cut.stepNum}/4
          </span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                style={{
                  width: n === cut.stepNum ? 24 : 11,
                  height: 11,
                  borderRadius: 999,
                  background: n <= cut.stepNum! ? cut.accent : 'rgba(255,255,255,0.22)',
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      {/* 하단 카드 — 아래 안전선(<=1428px) 엄수, 단색 흰색/먹색 통일(#61 노란색 0%) */}
      <div
        style={{
          position: 'absolute',
          left: 58,
          width: 844,
          top: cardTop,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: subOpacity,
          transform: `translateY(${(1 - enter) * 10}px)`,
        }}
      >
        <div
          style={{
            background: isHeroWave ? 'rgba(248, 250, 252, 0.94)' : '#000000',
            border: isHeroWave
              ? '2px solid rgba(251, 113, 133, 0.72)'
              : `2px solid ${isLesson ? cut.accent + '88' : 'rgba(226, 232, 240, 0.34)'}`,
            borderRadius: 24,
            padding: isLesson ? '22px 42px 24px' : '22px 38px 24px',
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.45)',
            maxWidth: 844,
            minWidth: 590,
            textAlign: 'center',
          }}
        >
          {cut.korean ? (
            <div style={{ marginBottom: 6, transform: `scale(${0.92 + 0.08 * pop})` }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 22,
                }}
              >
                {isLesson && cut.stepNum ? (
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 999,
                      background: '#000000',
                      border: `3px solid ${cut.accent}`,
                      color: cut.accent,
                      fontFamily: FONT_FAMILY,
                      fontWeight: 900,
                      fontSize: 26,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {cut.stepNum}
                  </span>
                ) : null}
                <span
                  style={{
                    fontFamily: KO_FONT,
                    fontWeight: 900,
                    fontSize: koFontSize,
                    lineHeight: 1.08,
                    color: '#FFFFFF',
                    textShadow: '0 0 3px #000000',
                    letterSpacing: -0.6,
                  }}
                >
                  {cut.korean}
                </span>
              </div>
              {cut.pron ? (
                <div
                  style={{
                    fontFamily: FONT_FAMILY,
                    fontWeight: 700,
                    fontSize: 30,
                    lineHeight: 1.2,
                    color: '#E2E8F0',
                    textShadow: '0 0 3px #000000',
                    letterSpacing: 0.4,
                    marginTop: 5,
                  }}
                >
                  [{cut.pron}]
                </div>
              ) : null}
            </div>
          ) : null}

          {cut.lines.map((line, i) => (
            <div
              key={i}
              style={{
                fontFamily: FONT_FAMILY,
                fontWeight: 800,
                fontSize: line.length > 32 ? 34 : isLesson ? 40 : 38,
                lineHeight: 1.24,
                color: isHeroWave ? '#0F172A' : '#FFFFFF',
                letterSpacing: -0.2,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      </div>

      {/* 컷 전환 RIVET 록 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.18 : 0.22} />
      ) : null}
    </AbsoluteFill>
  );
};

export const RivetIntro: React.FC = () => {
  let cursor = 0;
  const spans = CUTS.map((cut, index) => {
    const start = cursor;
    cursor += cut.frames;
    return { cut, index, start };
  });
  const c06Span = spans.find((s) => s.cut.id === 'C06a') || spans[spans.length - 1];

  return (
    <AbsoluteFill style={{ backgroundColor: '#121826' }}>
      <FontStyle />
      {spans.map(({ cut, index, start }) => (
        <Sequence key={cut.id} from={start} durationInFrames={cut.frames}>
          <CutScene cut={cut} index={index} />
        </Sequence>
      ))}

      {/* 공식 RIVET 128 BPM 얼터너티브 록 34초 연속 루프 BGM — 끊김 0초 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 8], [0.45, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 18, TOTAL_FRAMES], [1, 0], clamp);
          return 0.19 * fadeIn * fadeOut;
        }}
      />

      {/* 마지막 엔딩 RIVET 메탈릭 워드마크 등장 리벳 임팩트 */}
      {c06Span ? (
        <Sequence from={c06Span.start + 4} durationInFrames={60}>
          <Audio src={staticFile('sfx/rivet_impact.wav')} volume={0.22} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
