// E67 「ㄱㅇㅇ = 귀여워」 메신저 칸(5 · 6칸) — 화면 가득 Remotion으로 그린다(장부 조건 ⑴ — 그림 속 작은 폰 글자는 안 읽힌다).
// 안전선: 왼쪽 65 · 오른쪽 920 · 위 269 · 아래 1428px 안에 모든 글을 둔다.
// 셀카는 s1 시작 그림을 오린 것, 프로필은 이 편에서 구운 까몽 펠트 그림(판/kkamong_*.png) — 마스코트 정본 PNG는 쓰지 않는다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { EN, KO } from '../lib/fonts';

export const FPS = 30;
const fr = (s: number) => Math.round(s * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const INK = '#2B2230';
export const ME = '#F27A6B'; // 몽글 산호색
export const BG = '#FFF8EE';

// 장면 안 초(0 = 5칸 시작)
export const T = {
  ask: 0.3, // 몽글 「???」
  again: 1.2, // 친구 「ㄱㅇㅇ!!」
  blink: 1.55,
  stage: 2.1, // 큰 글자 판
  word: 2.5, // 친구 「귀여워!!」
  fly: [2.9, 3.3, 3.7], // 모음이 날아가기 시작
  card: 4.4,
  use: 5.2,
  end: 6.6,
};
const FLY = 0.45;

const pop = (frame: number, at: number, fps: number) => spring({ frame: frame - fr(at), fps, config: { damping: 13, stiffness: 180 } });

export const Bubble: React.FC<{ at: number; me?: boolean; children: React.ReactNode; size?: number; y: number }> = ({ at, me, children, size = 96, y }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < fr(at)) return null;
  const p = pop(frame, at, fps);
  return (
    <div style={{ position: 'absolute', top: y, left: me ? undefined : 190, right: me ? 1080 - 900 : undefined, transform: `scale(${0.6 + 0.4 * p})`, transformOrigin: me ? '100% 100%' : '0% 100%', opacity: Math.min(1, p * 1.5) }}>
      <div style={{ background: me ? ME : '#FFFFFF', color: me ? '#fff' : INK, fontFamily: KO, fontWeight: 800, fontSize: size, lineHeight: 1, padding: '22px 36px 26px', borderRadius: 44, boxShadow: '0 6px 18px rgba(0,0,0,0.12)', border: me ? 'none' : `3px solid #EADFCF` }}>
        {children}
      </div>
    </div>
  );
};

// 친구 「ㄱㅇㅇ!!」 — ㅇㅇ가 두 눈처럼 깜빡인다(4칸 「얼굴」 오해를 잇는다)
const Blinky: React.FC = () => {
  const frame = useCurrentFrame();
  const b = frame >= fr(T.blink) && frame < fr(T.blink) + 4 ? 0.15 : frame >= fr(T.blink) + 9 && frame < fr(T.blink) + 13 ? 0.15 : 1;
  return (
    <span>
      ㄱ<span style={{ display: 'inline-block', transform: `scaleY(${b})` }}>ㅇ</span><span style={{ display: 'inline-block', transform: `scaleY(${b})` }}>ㅇ</span>!!
    </span>
  );
};

const SYL = [
  { c: 'ㄱ', v: 'ㅟ', s: '귀' },
  { c: 'ㅇ', v: 'ㅕ', s: '여' },
  { c: 'ㅇ', v: 'ㅝ', s: '워' },
];
const TILE_X = [235, 490, 745]; // 글자 가운데 x
const TILE_Y = 600; // 글자 가운데 y
const WORD = { x: 360, y: 1235 }; // 「귀여워!!」 말풍선 속 글자 자리(대략)

const Stage: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < fr(T.stage)) return null;
  const dim = interpolate(frame, [fr(T.stage), fr(T.stage) + 6], [0, 0.72], clamp);
  const cardP = pop(frame, T.card, fps);
  const useO = interpolate(frame, [fr(T.use), fr(T.use) + 6], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: `rgba(43,34,48,${dim})` }} />
      {SYL.map((x, i) => {
        const appear = pop(frame, T.stage + i * 0.08, fps);
        const land = T.fly[i] + FLY;
        const done = frame >= fr(land);
        const bump = done ? 1 + 0.18 * Math.max(0, 1 - (frame - fr(land)) / 8) : 1;
        return (
          <div key={i} style={{ position: 'absolute', left: TILE_X[i] - 115, top: TILE_Y - 140, width: 230, height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF', borderRadius: 40, border: `6px solid ${done ? ME : '#EADFCF'}`, transform: `scale(${appear * bump})`, boxShadow: '0 10px 30px rgba(0,0,0,0.25)' }}>
            <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 200, color: done ? ME : INK, lineHeight: 1 }}>{done ? x.s : x.c}</span>
          </div>
        );
      })}
      {/* 날아가는 모음 — 친구 말풍선 「귀여워!!」에서 위 글자로 */}
      {SYL.map((x, i) => {
        const a = fr(T.fly[i]);
        const b = fr(T.fly[i] + FLY);
        if (frame < a || frame >= b) return null;
        const t = interpolate(frame, [a, b], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
        const sx = WORD.x + i * 95;
        const px = sx + (TILE_X[i] - sx) * t;
        const py = WORD.y + (TILE_Y - WORD.y) * t - Math.sin(t * Math.PI) * 160;
        return (
          <div key={'v' + i} style={{ position: 'absolute', left: px - 60, top: py - 60, width: 120, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: KO, fontWeight: 900, fontSize: 120, color: '#FFD447', textShadow: '0 0 18px rgba(255,212,71,0.9), 0 4px 0 #B8860B', transform: `rotate(${(1 - t) * 30}deg) scale(${1 - 0.5 * Math.max(0, t - 0.7) / 0.3})`, opacity: t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1 }}>
            {x.v}
          </div>
        );
      })}
      {/* 카드 — 「=」 대신 means(교훈 L11) */}
      {frame >= fr(T.card) ? (
        <div style={{ position: 'absolute', left: 90, width: 800, top: 790, transform: `scale(${0.7 + 0.3 * cardP})`, opacity: Math.min(1, cardP * 1.5), textAlign: 'center', background: '#FFFDF7', borderRadius: 36, padding: '22px 26px 26px', border: `5px solid ${INK}` }}>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 60, color: INK, lineHeight: 1.15 }}>
            <span style={{ fontFamily: KO }}>ㄱㅇㅇ</span> means <span style={{ fontFamily: KO, color: ME }}>귀여워</span>
          </div>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 50, color: '#1D5FBF', marginTop: 8 }}>gwi-yeo-wo · “so cute”</div>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 44, color: '#6B5A4E', marginTop: 12, opacity: useO }}>Koreans text just the first sounds.</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const ChatTop: React.FC = () => (
  <>
      {/* 위 띠: 친구 이름과 프로필(위 안전선 269 아래로) */}
      <div style={{ position: 'absolute', top: 280, left: 90, right: 180, display: 'flex', alignItems: 'center', gap: 22 }}>
        <div style={{ width: 92, height: 92, borderRadius: 999, overflow: 'hidden', background: '#FFE3B3', border: '4px solid #fff', boxShadow: '0 3px 10px rgba(0,0,0,0.15)' }}>
          <Img src={staticFile('still/kkamong.jpg')} style={{ width: 92, height: 92, objectFit: 'cover' }} />
        </div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: INK }}>Minji</div>
      </div>
      <div style={{ position: 'absolute', top: 395, left: 65, right: 160, height: 3, background: '#EADFCF' }} />
      {/* 앞 대화: 몽글 셀카 → 친구 ㄱㅇㅇ */}
      <div style={{ position: 'absolute', top: 430, right: 180, width: 300, height: 300, borderRadius: 36, overflow: 'hidden', background: '#2E3A66', boxShadow: '0 6px 18px rgba(0,0,0,0.15)' }}>
        <Img src={staticFile('still/selfie.jpg')} style={{ width: 300, height: 300, objectFit: 'cover' }} />
      </div>
  </>
);

export const MessengerScene: React.FC<{ sound?: boolean }> = ({ sound = true }) => {
  const frame = useCurrentFrame();
  const wordOn = frame >= fr(T.word);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <ChatTop />
      <Bubble at={-1} y={760}>ㄱㅇㅇ</Bubble>
      <Bubble at={T.ask} me y={900}>???</Bubble>
      <Bubble at={T.again} y={1040} size={120}>
        <Blinky />
      </Bubble>
      <Stage />
      {wordOn ? (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <Bubble at={T.word} y={1170} size={110}>
            <span style={{ letterSpacing: 6 }}>귀여워!!</span>
          </Bubble>
        </div>
      ) : null}
      {sound ? (
        <>
          <Sequence from={fr(T.ask)} durationInFrames={fr(0.6)}><Audio src={staticFile('sfx/click.wav')} volume={0.5} /></Sequence>
          <Sequence from={fr(T.again)} durationInFrames={fr(1)}><Audio src={staticFile('sfx/dingdong.wav')} volume={0.35} /></Sequence>
          <Sequence from={fr(T.stage)} durationInFrames={fr(0.8)}><Audio src={staticFile('sfx/whoosh.wav')} volume={0.4} /></Sequence>
          <Sequence from={fr(T.word)} durationInFrames={fr(1)}><Audio src={staticFile('sfx/pop.wav')} volume={0.5} /></Sequence>
          {T.fly.map((t, i) => (
            <Sequence key={i} from={fr(t + FLY)} durationInFrames={fr(1)}><Audio src={staticFile('sfx/sparkle.wav')} volume={0.3 + i * 0.1} /></Sequence>
          ))}
          <Sequence from={fr(T.card)} durationInFrames={fr(1.5)}><Audio src={staticFile('sfx/tada.wav')} volume={0.3} /></Sequence>
        </>
      ) : null}
    </AbsoluteFill>
  );
};
