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
  stepNum?: number; // 1..4 for C02..C05
  korean?: string;
  pron?: string;
  subHint?: string;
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
  const subOpacity = interpolate(f, [0, 5, cut.frames - 5, cut.frames], [0, 1, 1, 0.88], clamp);

  const isCta = cut.id === 'C06';
  const isLesson = typeof cut.stepNum === 'number';
  // P1 수정: C02(도하)·C03(카일) 타이트 클로즈업 입·턱을 완전히 드러내면서 아래 안전선(1428px) 안쪽 유지
  const isTightFace = cut.id === 'C02' || cut.id === 'C03';
  const videoShiftY = cut.id === 'C02' ? -96 : cut.id === 'C03' ? -52 : 0;
  const videoScale = cut.id === 'C02' ? 1.11 : cut.id === 'C03' ? 1.06 : 1;
  const cardTop = isCta ? 1272 : isLesson ? 1254 : 1205;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0D14' }}>
      <OffthreadVideo
        src={staticFile(`cuts/${cut.file}`)}
        style={{
          width: 1080,
          height: 1920,
          objectFit: 'cover',
          transform: videoShiftY ? `translateY(${videoShiftY}px) scale(${videoScale})` : undefined,
        }}
        volume={1.08}
      />

      {/* 상단 왼쪽 멤버 배지 — 안전선(x>=84, y>=282) + 순흑 대비 및 넉넉한 자간 */}
      <div
        style={{
          position: 'absolute',
          left: 84,
          top: 284,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 18,
          padding: '24px 38px 25px',
          borderRadius: 16,
          background: '#000000',
          border: '2px solid #000000',
          boxShadow: '0 12px 30px rgba(0, 0, 0, 0.50)',
          transform: `translateY(${(1 - enter) * -12}px) scale(${0.92 + 0.08 * enter})`,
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
            fontWeight: 700,
            fontSize: 30,
            letterSpacing: 2.8,
            color: '#F1F5F9',
            textShadow: '0 0 2px #000000',
            lineHeight: 1,
          }}
        >
          {cut.member}
        </span>
        <span
          style={{
            fontFamily: FONT_FAMILY,
            fontWeight: 600,
            fontSize: 24,
            letterSpacing: 2.2,
            color: '#94A3B8',
            textShadow: '0 0 2px #000000',
            lineHeight: 1,
          }}
        >
          {cut.role}
        </span>
      </div>

      {/* 상단 오른쪽 4단계 뜻 진행 게이지(L11: n/4 + 뜻 표시, 크기·대비 강화) */}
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
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.50)',
            transform: `translateY(${(1 - enter) * -12}px)`,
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
            УТГА {cut.stepNum}/4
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

      {/* 하단 한국어 키워드 + 번호 배지 + 몽골어 뜻 카드 — 콤팩트 높이로 안전선(<=1428px) 및 입·턱 완전 노출 */}
      <div
        style={{
          position: 'absolute',
          left: 68,
          width: 824,
          top: cardTop,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: subOpacity,
          transform: `translateY(${(1 - enter) * 14}px)`,
        }}
      >
        <div
          style={{
            background: 'rgba(8, 12, 22, 0.92)',
            border: `2px solid ${isLesson ? cut.accent + '77' : 'rgba(255, 255, 255, 0.24)'}`,
            borderRadius: 24,
            padding: isLesson ? '14px 30px 16px' : cut.korean ? '18px 30px 20px' : '18px 28px 20px',
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.45)',
            maxWidth: 824,
            minWidth: cut.korean ? 560 : 620,
            textAlign: 'center',
          }}
        >
          {cut.korean ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 16,
                marginBottom: isLesson ? 6 : 8,
                transform: `scale(${0.88 + 0.12 * pop})`,
              }}
            >
              {isLesson && cut.stepNum ? (
                <span
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 999,
                    background: cut.accent,
                    color: '#060A12',
                    fontFamily: FONT_FAMILY,
                    fontWeight: 900,
                    fontSize: 32,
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
                  fontSize: isTightFace ? 68 : isLesson ? 72 : 70,
                  lineHeight: 1.05,
                  color: cut.accent,
                  letterSpacing: -0.8,
                }}
              >
                {cut.korean}
              </span>
              {cut.pron ? (
                <span
                  style={{
                    fontFamily: FONT_FAMILY,
                    fontWeight: 700,
                    fontSize: 32,
                    color: '#E2E8F0',
                    letterSpacing: 0.4,
                  }}
                >
                  [{cut.pron}]
                </span>
              ) : null}
            </div>
          ) : null}

          {cut.lines.map((line, i) => (
            <div
              key={i}
              style={{
                fontFamily: FONT_FAMILY,
                fontWeight: 800,
                fontSize: isLesson ? 42 : line.length > 36 ? 35 : 40,
                lineHeight: 1.24,
                color: isCta && i === cut.lines.length - 1 ? '#93C5FD' : '#FFFFFF',
                letterSpacing: -0.2,
              }}
            >
              {line}
            </div>
          ))}

          {cut.subHint ? (
            <div
              style={{
                fontFamily: FONT_FAMILY,
                fontWeight: 700,
                fontSize: 24,
                lineHeight: 1.2,
                color: '#CBD5E1',
                marginTop: 4,
              }}
            >
              {cut.subHint}
            </div>
          ) : null}
        </div>
      </div>

      {/* 컷 전환 및 강조 CC0 SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.22 : 0.25} />
      ) : null}
    </AbsoluteFill>
  );
};

export const NoctinJinjja: React.FC = () => {
  let cursor = 0;
  const spans = CUTS.map((cut, index) => {
    const start = cursor;
    cursor += cut.frames;
    return { cut, index, start };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0D14' }}>
      <FontStyle />
      {spans.map(({ cut, index, start }) => (
        <Sequence key={cut.id} from={start} durationInFrames={cut.frames}>
          <CutScene cut={cut} index={index} />
        </Sequence>
      ))}

      {/* 세련된 더킹 BGM — 목소리 대비 균형 유지, 끝 페이드아웃 */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 10], [0.5, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 20, TOTAL_FRAMES], [1, 0], clamp);
          return 0.24 * fadeIn * fadeOut;
        }}
      />

      {/* 마지막 엔딩 NOCTIN 문라이트 실버 워드마크 등장 박자 차임 */}
      <Sequence from={Math.max(0, TOTAL_FRAMES - 54)} durationInFrames={54}>
        <Audio src={staticFile('sfx/chime.wav')} volume={0.22} />
      </Sequence>
    </AbsoluteFill>
  );
};
