import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import cutsData from './cuts.json';

export const FPS = 48;

export interface CutItem {
  id: string;
  kind: 'hook' | 'member' | 'outro';
  startFrame: number;
  frames: number;
  num?: string;
  member: string;
  mood?: string;
  korean?: string;
  pron?: string;
  mnMain: string;
  mnAccent?: string;
  mnSub?: string;
  voiceFile: string;
  voiceDelayFrames: number;
  sfx?: string;
}

export const CUTS: CutItem[] = cutsData as CutItem[];
export const TOTAL_FRAMES = CUTS.reduce((sum, c) => sum + c.frames, 0);

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_KR_SERIF = "'NotoSerifKRMN', 'SUITMN', serif";
const FONT_SANS = "'InterTightMN', 'SUITMN', sans-serif";
const FONT_MONO = "'DMMonoMN', 'InterTightMN', monospace";

// Crisp layered text shadow — high legibility without any AI-slop box or pill chrome (VID-ED-04: no WebkitTextStroke!)
const EDITORIAL_SHADOW = '0 2px 14px rgba(4, 8, 20, 0.92), 0 6px 32px rgba(4, 8, 20, 0.72)';
const SUBTLE_SHADOW = '0 1px 10px rgba(4, 8, 20, 0.88), 0 3px 18px rgba(4, 8, 20, 0.60)';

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

  const enter = spring({ frame: f, fps, config: { damping: 20, stiffness: 190, mass: 0.7 } });
  const subEnter = spring({ frame: Math.max(0, f - 7), fps, config: { damping: 20, stiffness: 175, mass: 0.75 } });
  const exitOpacity = interpolate(f, [cut.frames - 10, cut.frames], [1, 0], clamp);
  const fadeIn = interpolate(f, [0, 10], [0, 1], clamp);
  const opacity = fadeIn * exitOpacity;
  const subOpacity = interpolate(f, [6, 16], [0, 1], clamp) * exitOpacity;
  const lineWidth = interpolate(enter, [0, 1], [0, 62], clamp);
  // Subtle living editorial drift at 48fps so typography breathes gently with the camera push-in
  const microScale = interpolate(f, [0, cut.frames], [1, 1.022], clamp);

  return (
    <AbsoluteFill>
      {/* Natural whisper-soft atmospheric bottom gradient ONLY over dark clothing zone — zero dark box or muddy cloud */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 820,
          background:
            'linear-gradient(to top, rgba(4, 7, 16, 0.88) 0%, rgba(4, 7, 16, 0.56) 46%, rgba(4, 7, 16, 0.14) 76%, rgba(4, 7, 16, 0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* TOP EDITORIAL CREDIT — ZERO box, ZERO rounded pill! Omitted on C06 so AE vector NOCTIN wordmark owns the top sky alone */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 82,
            top: 292,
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
              letterSpacing: 6.5,
              color: '#F8FAFC',
              textShadow: SUBTLE_SHADOW,
            }}
          >
            NOCTIN
          </span>
          <span
            style={{
              width: 1.5,
              height: 22,
              background: 'rgba(147, 197, 253, 0.75)',
            }}
          />
          <span
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: 3.8,
              color: '#93C5FD',
              textShadow: SUBTLE_SHADOW,
            }}
          >
            SYNK LAB
          </span>
        </div>
      )}

      {cut.kind === 'member' && (
        <div
          style={{
            position: 'absolute',
            left: 82,
            top: 286,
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
                color: '#7DD3FC',
                textShadow: SUBTLE_SHADOW,
                lineHeight: 1,
              }}
            >
              {cut.num}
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
          <div
            style={{
              width: lineWidth,
              height: 1.5,
              background: 'rgba(125, 211, 252, 0.8)',
            }}
          />
          {cut.mood && (
            <span
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 600,
                fontSize: 23,
                letterSpacing: 1.2,
                color: '#E2E8F0',
                textShadow: SUBTLE_SHADOW,
                marginTop: 2,
              }}
            >
              {cut.mood}
            </span>
          )}
        </div>
      )}

      {/* BOTTOM EDITORIAL TYPOGRAPHY — ZERO box, lowered cleanly into dark jacket zone (y=1240..1465) to avoid hands & skin highlights */}
      {cut.kind === 'hook' && (
        <div
          style={{
            position: 'absolute',
            left: 72,
            width: 834,
            top: 1320,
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
              fontSize: 40,
              lineHeight: 1.24,
              color: '#FFFFFF',
              textShadow: EDITORIAL_SHADOW,
              letterSpacing: -0.2,
            }}
          >
            {cut.mnMain}
          </div>
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 45,
              lineHeight: 1.22,
              color: '#FFFFFF',
              textShadow: EDITORIAL_SHADOW,
              opacity: subOpacity,
              transform: `translateY(${(1 - subEnter) * 10}px)`,
            }}
          >
            <span>{cut.mnSub} </span>
            <span style={{ color: '#7DD3FC' }}>{cut.mnAccent}</span>
          </div>
        </div>
      )}

      {cut.kind === 'member' && (
        <div
          style={{
            position: 'absolute',
            left: 72,
            width: 834,
            top: 1245,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 12,
            opacity,
            transform: `translateY(${(1 - enter) * 18}px) scale(${microScale})`,
          }}
        >
          {/* Hero Korean Expression — zero trailing period per [K6] */}
          <div
            style={{
              fontFamily: FONT_KR_SERIF,
              fontWeight: 600,
              fontSize: 66,
              lineHeight: 1.14,
              color: '#FFFFFF',
              letterSpacing: -0.8,
              textShadow: EDITORIAL_SHADOW,
            }}
          >
            {cut.korean}
          </div>
          {/* Cyrillic Pronunciation Guide — bumped to 32px crisp moonlight-ice white for instant mobile legibility */}
          {cut.pron && (
            <div
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 700,
                fontSize: 32,
                lineHeight: 1.24,
                color: '#BAE6FD',
                letterSpacing: 0.3,
                textShadow: EDITORIAL_SHADOW,
                opacity: subOpacity,
                transform: `translateY(${(1 - subEnter) * 8}px)`,
              }}
            >
              {cut.pron}
            </div>
          )}
          {/* Mongolian Meaning */}
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 700,
              fontSize: 34,
              lineHeight: 1.26,
              color: '#FFFFFF',
              letterSpacing: -0.1,
              textShadow: EDITORIAL_SHADOW,
              marginTop: 2,
              opacity: subOpacity,
              transform: `translateY(${(1 - subEnter) * 10}px)`,
            }}
          >
            {cut.mnMain}
          </div>
        </div>
      )}

      {cut.kind === 'outro' && (
        <div
          style={{
            position: 'absolute',
            left: 72,
            width: 834,
            top: 1320,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 12,
            opacity,
            transform: `translateY(${(1 - enter) * 16}px) scale(${microScale})`,
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 27,
              letterSpacing: 1.4,
              color: '#F8FAFC',
              textShadow: EDITORIAL_SHADOW,
              display: 'flex',
              gap: 16,
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'nowrap',
            }}
          >
            <span><span style={{ color: '#7DD3FC', fontFamily: FONT_MONO }}>1</span> KYLE</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <span><span style={{ color: '#7DD3FC', fontFamily: FONT_MONO }}>2</span> JAYDEN</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <span><span style={{ color: '#7DD3FC', fontFamily: FONT_MONO }}>3</span> DOHA</span>
            <span style={{ opacity: 0.45 }}>|</span>
            <span><span style={{ color: '#7DD3FC', fontFamily: FONT_MONO }}>4</span> TAEHYUK</span>
          </div>
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: 41,
              lineHeight: 1.22,
              color: '#FFFFFF',
              textShadow: EDITORIAL_SHADOW,
              opacity: subOpacity,
            }}
          >
            {cut.mnMain}
          </div>
          {cut.mnSub && (
            <div
              style={{
                fontFamily: FONT_SANS,
                fontWeight: 800,
                fontSize: 33,
                lineHeight: 1.24,
                color: '#7DD3FC',
                textShadow: EDITORIAL_SHADOW,
                opacity: subOpacity,
              }}
            >
              {cut.mnSub}
            </div>
          )}
        </div>
      )}

      {/* Clean Studio Master Voice synced frame-accurately to lip movement */}
      <Sequence from={cut.voiceDelayFrames}>
        <Audio src={staticFile(`vo/${cut.voiceFile}`)} volume={1.06} />
      </Sequence>

      {/* Subtle Dark Night Transition SFX */}
      {cut.sfx ? (
        <Audio src={staticFile(`sfx/${cut.sfx}`)} volume={index === 0 ? 0.24 : 0.20} />
      ) : null}
    </AbsoluteFill>
  );
};

export const NoctinA: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#070B14' }}>
      <FontStyle />
      {/* Base 48fps AE 2027 Optical Flow + 32bpc Grade + Pure Vector NOCTIN Endcard Master */}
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

      {/* Custom NOCTIN Dark Synth R&B BGM — smoothly ducked under dialogue, swells gently on intro/outro */}
      <Audio
        src={staticFile('bgm.wav')}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 18], [0.4, 1], clamp);
          const fadeOut = interpolate(f, [TOTAL_FRAMES - 38, TOTAL_FRAMES], [1, 0], clamp);
          // Gentle swell during last 1.2s wave finale after speech ends
          const outroSwell = interpolate(f, [TOTAL_FRAMES - 66, TOTAL_FRAMES - 48], [1, 1.35], clamp);
          return 0.24 * fadeIn * fadeOut * outroSwell;
        }}
      />

      {/* Midnight Pulse Shimmer on C06 NOCTIN Wordmark Reveal */}
      <Sequence from={Math.max(0, TOTAL_FRAMES - 72)} durationInFrames={72}>
        <Audio src={staticFile('sfx/midnight_pulse.wav')} volume={0.22} />
      </Sequence>
    </AbsoluteFill>
  );
};
