// LAB 영어 E74 「자! — 같은 소리, 네 순간」 — 몽글 칸(Flow 샷)과 수첩 칸(Remotion)을 잇는다.
// 글은 모두 가로 65~920 · 위 269 · 아래 1428 안. 이모지 없음, 「=」 대신 means(교훈 L11).
// 샷은 SHOTS의 vid가 있으면 4K 영상, 없으면 still(시작 그림), 둘 다 없으면 빈 판 — 다음 회차가 굽고 채운다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { EN, KO } from '../lib/fonts';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const INK = '#2B2230';
const ME = '#E8604C';
const BLUE = '#1D5FBF';
const PAPER = '#FFFBEF';

export type Shot = { at: number; len: number; still?: string; vid?: string; from?: number; rate?: number; zoom: number; ox: number; oy: number };
export const SHOTS: Record<string, Shot> = {
  s1: { at: 0, len: 2.6, still: 's1.jpg', zoom: 1, ox: 50, oy: 55 }, // 아침 방 · 캔커피 「자!」
  s2: { at: 2.6, len: 2.4, still: 's2.jpg', zoom: 1, ox: 50, oy: 50 }, // 눈 캠퍼스 셀카 「자, 하나 둘 셋!」
  s3: { at: 5.0, len: 2.4, still: 's3.jpg', zoom: 1, ox: 50, oy: 55 }, // 밤 방 불 끄기 「자!」
  s4: { at: 9.6, len: 2.4, still: 's4.jpg', vid: 's4.mp4', from: 0, zoom: 1, ox: 70, oy: 45 }, // 교실 교수님 손뼉 「자!」
  s5: { at: 12.0, len: 2.2, still: 's5.jpg', vid: 's5.mp4', from: 0.2, zoom: 1, ox: 40, oy: 55 }, // 핵심 — 털썩 잠듦
  s5b: { at: 14.2, len: 2.8, still: 's5.jpg', vid: 's5.mp4', from: 2.0, rate: 0.3, zoom: 1.08, ox: 40, oy: 55 }, // 잠든 몽글 · 뜻 줄
  s6: { at: 17.0, len: 2.3, still: 's6.jpg', zoom: 1, ox: 50, oy: 55 }, // 룸메이트 캔커피 「자!」 → 몽글 번쩍
  s7: { at: 19.3, len: 2.2, still: 's7.jpg', zoom: 1, ox: 50, oy: 55 }, // 몽글 꾸벅 · 캔 밀기 「자!」
  s8: { at: 21.5, len: 2.9, still: 's8.jpg', zoom: 1, ox: 50, oy: 50 }, // 교수님 둘째 「자!」 → 룸메이트 털썩
};
export const NOTE = { at: 7.4, len: 2.2 }; // 4칸 수첩
export const FILM = SHOTS.s8.at + SHOTS.s8.len; // 24.4초
export const SCENE = { at: SHOTS.s4.at, len: SHOTS.s5b.at + SHOTS.s5b.len - SHOTS.s4.at }; // 한 장면 5~7칸 6.0초

const 뜸 = (frame: number, at: number, fps: number) => spring({ frame: frame - fr(at), fps, config: { damping: 14, stiffness: 170 } });

const ShotLayer: React.FC<{ s: Shot }> = ({ s }) => {
  const frame = useCurrentFrame();
  const z = s.zoom * interpolate(frame, [0, fr(s.len)], [1, 1.08], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${s.ox}% ${s.oy}%`, background: '#3A3340' }}>
      {s.vid ? (
        <OffthreadVideo src={staticFile(`vid/${s.vid}`)} muted startFrom={fr(s.from ?? 0)} playbackRate={s.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : s.still ? (
        <Img src={staticFile(`still/${s.still}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : null}
    </AbsoluteFill>
  );
};

// 말풍선 — 말한 사람 쪽 꼬리(L21), 한글 + 읽기 + 뜻
const Say: React.FC<{ at: number; ko: string; read: string; mean: string; left: number; top: number; tail: 'left' | 'right' | 'down'; color?: string }> = ({ at, ko, read, mean, left, top, tail, color = INK }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < fr(at)) return null;
  const p = 뜸(frame, at, fps);
  const tailStyle: React.CSSProperties =
    tail === 'down'
      ? { left: '50%', bottom: -34, borderLeft: '22px solid transparent', borderRight: '22px solid transparent', borderTop: `34px solid ${INK}`, transform: 'translateX(-50%)' }
      : tail === 'right'
        ? { right: 60, bottom: -34, borderLeft: '22px solid transparent', borderRight: '22px solid transparent', borderTop: `34px solid ${INK}` }
        : { left: 60, bottom: -34, borderLeft: '22px solid transparent', borderRight: '22px solid transparent', borderTop: `34px solid ${INK}` };
  return (
    <div style={{ position: 'absolute', left, top, transform: `scale(${0.8 + 0.2 * p})`, transformOrigin: '50% 100%', opacity: Math.min(1, p * 1.5) }}>
      <div style={{ position: 'relative', background: '#FFFDF7', border: `6px solid ${INK}`, borderRadius: 44, padding: '14px 40px 18px', textAlign: 'center' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 116, color, lineHeight: 1.05 }}>{ko}</div>
        <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 44, color: '#6B5A4E' }}>{read}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: BLUE }}>{mean}</div>
        <div style={{ position: 'absolute', width: 0, height: 0, ...tailStyle }} />
      </div>
    </div>
  );
};

// 시각이 넘어가는 칸의 위 한 줄(L05)
const When: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0, fps);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: 290, textAlign: 'center', opacity: Math.min(1, p * 1.5) }}>
      <span style={{ display: 'inline-block', background: 'rgba(43,34,48,0.82)', color: '#fff', fontFamily: EN, fontWeight: 800, fontSize: 54, borderRadius: 26, padding: '10px 28px 14px' }}>{text}</span>
    </div>
  );
};

// 수첩 종이 — 머리 줄 「Mongle's notes」
const Paper: React.FC<{ children: React.ReactNode; top: number; scale?: number }> = ({ children, top, scale = 1 }) => (
  <div style={{ position: 'absolute', left: 90, width: 800, top, transform: `scale(${scale})`, transformOrigin: '50% 0%' }}>
    <div style={{ background: PAPER, borderRadius: 18, boxShadow: '0 10px 26px rgba(0,0,0,0.3)', padding: '20px 36px 26px', backgroundImage: 'repeating-linear-gradient(#FFFBEF 0px, #FFFBEF 70px, #CFE0F2 71px, #FFFBEF 73px)' }}>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: '#9A7B5C', marginBottom: 6 }}>Mongle's notes</div>
      {children}
    </div>
  </div>
);
const NoteLine: React.FC<{ meaning: string; strike?: number; big?: boolean }> = ({ meaning, strike = 0, big }) => (
  <div style={{ position: 'relative', fontFamily: EN, fontWeight: 800, fontSize: big ? 68 : 56, color: INK, lineHeight: 1.3 }}>
    <span style={{ fontFamily: KO, color: ME }}>자</span> means {meaning}
    {strike > 0 ? <div style={{ position: 'absolute', left: 0, top: '52%', height: 6, width: `${strike * 100}%`, background: '#D92D20', borderRadius: 3 }} /> : null}
  </div>
);

// 4칸 — 수첩: 세 줄, 마지막 SLEEP에 동그라미, 앞 두 줄 긋기 「The newest one wins」
const Notebook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = interpolate(frame, [fr(0.6), fr(1.0)], [0, 1], clamp);
  const c = 뜸(frame, 0.5, fps);
  const w = 뜸(frame, 1.2, fps);
  return (
    <AbsoluteFill style={{ background: '#E9DCC6' }}>
      <div style={{ position: 'absolute', left: 65, width: 855, top: 300, textAlign: 'center', fontFamily: EN, fontWeight: 800, fontSize: 54, color: '#6B5A4E' }}>3 meanings so far…</div>
      <Paper top={420}>
        <NoteLine meaning="here you go" strike={s} />
        <NoteLine meaning="ready" strike={s} />
        <div style={{ position: 'relative' }}>
          <NoteLine meaning="SLEEP" big />
          <div style={{ position: 'absolute', left: -14, top: -8, width: 470, height: 100, border: '7px solid #D92D20', borderRadius: '50%', opacity: c, transform: `scale(${0.8 + 0.2 * c})` }} />
        </div>
      </Paper>
      {frame >= fr(1.2) ? (
        <div style={{ position: 'absolute', left: 65, width: 855, top: 1080, textAlign: 'center', opacity: Math.min(1, w * 1.5) }}>
          <span style={{ display: 'inline-block', background: INK, color: '#fff', fontFamily: EN, fontWeight: 800, fontSize: 56, borderRadius: 28, padding: '12px 30px 16px' }}>
            The newest one wins: <span style={{ fontFamily: KO, color: '#FFC9BF' }}>자</span> = SLEEP
          </span>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// 6칸 — 몽글 머리 위에 수첩 줄이 번쩍, 이어 Z
const Flash: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0, fps);
  const out = interpolate(frame, [fr(1.9), fr(2.2)], [1, 0], clamp);
  const glow = 0.5 + 0.5 * Math.sin(frame / 2.2);
  return (
    <>
      {out > 0 ? (
        <div style={{ position: 'absolute', left: 65, width: 855, top: 360, textAlign: 'center', opacity: out * Math.min(1, p * 1.5), transform: `scale(${0.7 + 0.3 * p})` }}>
          <span style={{ display: 'inline-block', background: PAPER, border: '6px solid #D92D20', borderRadius: 26, padding: '10px 34px 14px', fontFamily: EN, fontWeight: 900, fontSize: 84, color: INK, boxShadow: `0 0 ${30 + 30 * glow}px rgba(255,214,120,0.9)` }}>
            <span style={{ fontFamily: KO, color: ME }}>자</span> = SLEEP
          </span>
        </div>
      ) : null}
      <Zs at={1.0} x={300} y={900} />
    </>
  );
};

const Zs: React.FC<{ at: number; x: number; y: number }> = ({ at, x, y }) => {
  const frame = useCurrentFrame();
  return (
    <>
      {[0, 1, 2].map((i) => {
        const t0 = fr(at + i * 0.35);
        if (frame < t0) return null;
        const t = (frame - t0) / FPS;
        return (
          <div key={i} style={{ position: 'absolute', left: x - i * 60 - t * 30, top: y - i * 90 - t * 40, fontFamily: EN, fontWeight: 900, fontSize: 70 + i * 18, color: '#fff', opacity: Math.min(1, t * 3), textShadow: '0 4px 12px rgba(0,0,0,0.45)' }}>
            Z
          </div>
        );
      })}
    </>
  );
};

// 7칸 — 뜻 줄 한 줄(교수님 쪽)
const Meaning: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < fr(0.3)) return null;
  const p = 뜸(frame, 0.3, fps);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: 330, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.9 + 0.1 * p})` }}>
      <span style={{ display: 'inline-block', background: '#FFFDF7', border: `6px solid ${INK}`, borderRadius: 32, padding: '14px 36px 18px', fontFamily: EN, fontWeight: 900, fontSize: 66, color: INK }}>
        This <span style={{ fontFamily: KO, color: ME }}>자</span> = let's start!
      </span>
    </div>
  );
};

// 소리 [초, 파일, 크기]
const SFX: [number, string, number][] = [
  [SHOTS.s4.at + 0.3, 'click.wav', 0.55], // 손뼉
  [SHOTS.s5.at + 0.0, 'sparkle.wav', 0.35], // 수첩 번쩍
  [SHOTS.s5.at + 0.9, 'pop.wav', 0.5], // 털썩
];
const VO: [number, string][] = [
  [SHOTS.s4.at + 0.25, 'p1'],
];

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    {Object.entries(SHOTS).map(([k, s]) => (
      <Sequence key={k} from={fr(s.at)} durationInFrames={fr(s.len)} layout="none">
        <ShotLayer s={s} />
      </Sequence>
    ))}
    <Sequence from={fr(NOTE.at)} durationInFrames={fr(NOTE.len)} layout="none"><Notebook /></Sequence>
    <Sequence from={fr(SHOTS.s4.at)} durationInFrames={fr(SHOTS.s4.len)} layout="none">
      <When text="Next morning, 9 a.m. class" />
      <Say at={0.2} ko="자!" read="ja!" mean="(Alright…)" left={420} top={420} tail="right" />
    </Sequence>
    <Sequence from={fr(SHOTS.s5.at)} durationInFrames={fr(SHOTS.s5.len)} layout="none"><Flash /></Sequence>
    <Sequence from={fr(SHOTS.s5b.at)} durationInFrames={fr(SHOTS.s5b.len)} layout="none">
      <Meaning />
      <Zs at={0} x={300} y={900} />
    </Sequence>
    {VO.map(([t, id], i) => (
      <Sequence key={`vo${i}`} from={fr(t)} durationInFrames={fr(1.5)}><Audio src={staticFile(`vo/${id}.wav`)} /></Sequence>
    ))}
    {SFX.map(([t, f, v], i) => (
      <Sequence key={i} from={fr(t)} durationInFrames={fr(1.2)}><Audio src={staticFile(`sfx/${f}`)} volume={v} /></Sequence>
    ))}
  </AbsoluteFill>
);

// 한 장면 먼저 — 5~7칸만
export const Scene: React.FC = () => (
  <AbsoluteFill>
    <Sequence from={-fr(SCENE.at)} layout="none"><Film /></Sequence>
  </AbsoluteFill>
);
