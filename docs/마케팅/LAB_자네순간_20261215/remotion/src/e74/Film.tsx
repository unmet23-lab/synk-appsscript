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
  s1: { at: 0, len: 2.6, still: 's1.jpg', vid: 's1.mp4', from: 0, zoom: 1, ox: 50, oy: 55 }, // 아침 방 · 캔커피 「자!」
  s2: { at: 2.6, len: 2.4, still: 's2.jpg', vid: 's2.mp4', from: 0, zoom: 1, ox: 50, oy: 50 }, // 눈 캠퍼스 셀카 「자, 하나 둘 셋!」
  s3: { at: 5.0, len: 2.4, still: 's3.jpg', vid: 's3.mp4', from: 0, zoom: 1, ox: 50, oy: 55 }, // 밤 방 불 끄기 「자!」
  s4: { at: 9.6, len: 2.4, still: 's4.jpg', vid: 's4.mp4', from: 0, zoom: 1, ox: 70, oy: 45 }, // 교실 교수님 손뼉 「자!」
  s5: { at: 12.0, len: 2.2, still: 's5.jpg', vid: 's5.mp4', from: 0.2, zoom: 1, ox: 40, oy: 55 }, // 핵심 — 털썩 잠듦
  s5b: { at: 14.2, len: 1.6, still: 's5.jpg', vid: 's5.mp4', from: 2.0, rate: 0.3, zoom: 1.08, ox: 40, oy: 55 }, // 잠든 몽글 · 뜻 줄
  s5c: { at: 15.8, len: 1.2, still: 's5c.jpg', vid: 's5c.mp4', from: 0, zoom: 1, ox: 70, oy: 40 }, // 교수님 손 모은 채 굳음(장면 심사 지적)
  s6: { at: 17.0, len: 2.3, still: 's6.jpg', vid: 's6.mp4', from: 0, zoom: 1, ox: 50, oy: 55 }, // 룸메이트 캔커피 「자!」 → 몽글 번쩍
  s7: { at: 19.3, len: 2.2, still: 's7.jpg', vid: 's7.mp4', from: 0, zoom: 1, ox: 50, oy: 55 }, // 몽글 꾸벅 · 캔 밀기 「자!」
  s8: { at: 21.5, len: 2.9, still: 's8.jpg', vid: 's8.mp4', from: 0, zoom: 1, ox: 50, oy: 50 }, // 교수님 둘째 「자!」 → 룸메이트 털썩
};
export const NOTE = { at: 7.4, len: 2.2 }; // 4칸 수첩
export const FILM = SHOTS.s8.at + SHOTS.s8.len; // 24.4초
export const SCENE = { at: SHOTS.s4.at, len: SHOTS.s5c.at + SHOTS.s5c.len - SHOTS.s4.at }; // 한 장면 5~7칸 7.4초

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
const Say: React.FC<{ at: number; ko: string; read: string; mean: string; left: number; top: number; tail: 'left' | 'right' | 'down'; color?: string; size?: number; small?: string }> = ({ at, ko, read, mean, left, top, tail, color = INK, size = 116, small }) => {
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
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: size, color, lineHeight: 1.05, whiteSpace: 'nowrap' }}>{ko}</div>
        <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 44, color: '#6B5A4E', whiteSpace: 'nowrap' }}>{read}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: BLUE, whiteSpace: 'nowrap' }}>{mean}</div>
        {small ? <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 40, color: '#8A7A6E', whiteSpace: 'nowrap' }}>{small}</div> : null}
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
  <div style={{ position: 'relative', width: 'fit-content', fontFamily: EN, fontWeight: 800, fontSize: big ? 68 : 56, color: INK, lineHeight: 1.3 }}>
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
  const w = 뜸(frame, 0.5, fps);
  return (
    <AbsoluteFill style={{ background: '#E9DCC6' }}>
      <div style={{ position: 'absolute', left: 65, width: 855, top: 415, textAlign: 'center', fontFamily: EN, fontWeight: 800, fontSize: 54, color: '#6B5A4E' }}>3 meanings so far…</div>
      <Paper top={580}>
        <NoteLine meaning="here you go" strike={s} />
        <NoteLine meaning="ready" strike={s} />
        <div style={{ position: 'relative', width: 'fit-content', marginTop: 14 }}>
          <NoteLine meaning="SLEEP" big />
          <div style={{ position: 'absolute', inset: '-8px -21px', boxSizing: 'border-box', border: '7px solid #D92D20', borderRadius: 46, opacity: c, transform: `scale(${1.1 - 0.1 * c})` }} />
        </div>
      </Paper>
      {frame >= fr(0.5) ? (
        <div style={{ position: 'absolute', left: 65, width: 855, top: 1160, textAlign: 'center', opacity: Math.min(1, w * 1.5) }}>
          <span style={{ display: 'inline-block', background: INK, color: '#fff', fontFamily: EN, fontWeight: 800, fontSize: 50, borderRadius: 28, padding: '12px 30px 16px', whiteSpace: 'nowrap' }}>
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

// 1칸 머리 글 — 수첩 종이 꼴(L02), 0초부터
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0, fps);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: 285, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * 20}px)` }}>
      <div style={{ display: 'inline-block', background: PAPER, borderRadius: 22, boxShadow: '0 10px 26px rgba(0,0,0,0.3)', padding: '18px 34px 22px', borderLeft: '14px solid #E8604C' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: INK, lineHeight: 1.15, whiteSpace: 'nowrap' }}>
          My Korean roommate says <span style={{ fontFamily: KO, color: ME }}>자!</span> all day.
        </div>
        <div style={{ fontFamily: EN, fontWeight: 900, fontSize: 43, color: BLUE, lineHeight: 1.2, whiteSpace: 'nowrap' }}>Same sound… how many meanings?!</div>
      </div>
    </div>
  );
};

// 1~3칸 수첩 — 칸 아래쪽에 머물며 한 줄씩 쌓인다(P12 · P15)
const NOTE_LINES: [number, string][] = [
  [1.3, 'here you go'],
  [SHOTS.s2.at + 1.2, 'ready'],
  [SHOTS.s3.at + 1.1, 'go to sleep'],
];
const RunningNotes: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, NOTE_LINES[0][0], fps);
  if (frame < fr(NOTE_LINES[0][0])) return null;
  return (
    <div style={{ position: 'absolute', left: 120, width: 740, top: 1390, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ background: PAPER, borderRadius: 18, boxShadow: '0 10px 26px rgba(0,0,0,0.35)', padding: '14px 32px 18px', backgroundImage: 'repeating-linear-gradient(#FFFBEF 0px, #FFFBEF 62px, #CFE0F2 63px, #FFFBEF 65px)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 32, color: '#9A7B5C' }}>Mongle's notes</div>
        {NOTE_LINES.map(([at, m], i) => {
          if (frame < fr(at)) return null;
          const q = 뜸(frame, at, fps);
          return (
            <div key={i} style={{ fontFamily: EN, fontWeight: 800, fontSize: 43, color: INK, lineHeight: 1.16, opacity: Math.min(1, q * 1.5), transform: `translateX(${(1 - q) * -24}px)` }}>
              {i + 1}. <span style={{ fontFamily: KO, color: ME }}>자</span> means {m}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// 2칸 셀카 플래시
const PhotoFlash: React.FC<{ at: number }> = ({ at }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [fr(at), fr(at) + 2, fr(at + 0.35)], [0, 0.85, 0], clamp);
  return <AbsoluteFill style={{ background: '#fff', opacity: o }} />;
};

// 끝 다시 보기 수첩(마지막 1.2초)
const RECAP_AT = FILM - 1.7;
const Recap: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < fr(RECAP_AT)) return null;
  const p = 뜸(frame, RECAP_AT, fps);
  return (
    <div style={{ position: 'absolute', left: 90, width: 800, top: 1390, opacity: Math.min(1, p * 1.5), transform: `scale(${0.9 + 0.1 * p})`, transformOrigin: '50% 100%' }}>
      <div style={{ background: PAPER, borderRadius: 18, boxShadow: '0 10px 26px rgba(0,0,0,0.35)', padding: '16px 24px 20px', textAlign: 'center' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, whiteSpace: 'nowrap', color: INK, lineHeight: 1.25 }}>
          <span style={{ fontFamily: KO, color: ME }}>자!</span> here you go · ready · let's start
        </div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#6B5A4E', lineHeight: 1.25, whiteSpace: 'nowrap' }}>
          only bedtime <span style={{ fontFamily: KO, color: ME }}>자</span> = go to sleep
        </div>
      </div>
    </div>
  );
};

// 소리 [초, 파일, 크기] — 사건마다 하나(톡 · 찰칵 · 딸깍 · 사각 · 짝 · 털썩 · 반짝 · 스르륵)
const SFX: [number, string, number][] = [
  [0.3, 'pop.wav', 0.4], // 캔 톡
  [NOTE_LINES[0][0], 'tick.wav', 0.35], // 수첩 사각
  [SHOTS.s2.at + 1.5, 'click.wav', 0.55], // 셀카 찰칵
  [NOTE_LINES[1][0], 'tick.wav', 0.35],
  [SHOTS.s3.at + 0.2, 'click.wav', 0.4], // 불 딸깍
  [NOTE_LINES[2][0], 'tick.wav', 0.35],
  [NOTE.at + 0.6, 'whoosh.wav', 0.3], // 줄 긋기
  [NOTE.at + 0.5, 'pop.wav', 0.35], // 동그라미 뽁
  [SHOTS.s4.at + 0.3, 'click.wav', 0.55], // 손뼉 짝
  [SHOTS.s5.at + 0.0, 'sparkle.wav', 0.35], // 수첩 번쩍
  [SHOTS.s5.at + 0.9, 'pop.wav', 0.5], // 털썩
  [SHOTS.s6.at + 0.5, 'pop.wav', 0.4], // 캔 톡
  [SHOTS.s6.at + 0.9, 'sparkle.wav', 0.35], // 번쩍 깸
  [SHOTS.s7.at + 0.5, 'whoosh.wav', 0.3], // 캔 건넴 스르륵
  [SHOTS.s8.at + 0.3, 'click.wav', 0.55], // 손뼉 짝
  [SHOTS.s8.at + 1.0, 'pop.wav', 0.55], // 룸메이트 털썩
  [RECAP_AT, 'tada.wav', 0.3],
];
const VO: [number, string][] = [
  [0.3, 'r1'],
  [SHOTS.s2.at + 0.3, 'r2'],
  [SHOTS.s3.at + 0.3, 'r3'],
  [SHOTS.s4.at + 0.25, 'p1'],
  [SHOTS.s6.at + 0.4, 'r4'],
  [SHOTS.s7.at + 0.35, 'm9'],
  [SHOTS.s8.at + 0.25, 'p2'],
];

// 배경 음악(보유곡 05_Toddler-Kids 4~29초 — 0~4초 도입부는 조용해 음악층 꺼짐) — 평소 0.13, 말 동안 0.08, 끝 0.5초에 닫는다
const 음악크기 = (frame: number) => {
  const t = frame / FPS;
  let 말 = 0;
  for (const [at] of VO) 말 = Math.max(말, interpolate(t, [at - 0.15, at, at + 0.9, at + 1.2], [0, 1, 1, 0], clamp));
  const 끝 = interpolate(t, [FILM - 0.5, FILM], [1, 0], clamp);
  return (0.13 - 0.05 * 말) * 끝;
};

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Audio src={staticFile('bgm.wav')} volume={음악크기} endAt={fr(FILM)} />
    {Object.entries(SHOTS).map(([k, s]) => (
      <Sequence key={k} from={fr(s.at)} durationInFrames={fr(s.len)} layout="none">
        <ShotLayer s={s} />
      </Sequence>
    ))}
    <Sequence from={0} durationInFrames={fr(SHOTS.s1.len)} layout="none">
      <Head />
      <Say at={0.4} ko="자!" read="ja!" mean="here you go" left={250} top={620} tail="right" />
    </Sequence>
    <Sequence from={fr(SHOTS.s2.at)} durationInFrames={fr(SHOTS.s2.len)} layout="none">
      <PhotoFlash at={1.5} />
      <When text="That afternoon" />
      <Say at={0.3} ko="자, 하나 둘 셋!" read="ja, ha-na dul set!" mean="ready, 1, 2, 3!" left={95} top={420} tail="right" size={100} />
    </Sequence>
    <Sequence from={fr(SHOTS.s3.at)} durationInFrames={fr(SHOTS.s3.len)} layout="none">
      <When text="That night" />
      <Say at={0.3} ko="자!" read="ja!" mean="go to sleep" left={560} top={390} tail="left" />
    </Sequence>
    <Sequence from={0} durationInFrames={fr(NOTE.at)} layout="none"><RunningNotes /></Sequence>
    <Sequence from={fr(NOTE.at)} durationInFrames={fr(NOTE.len)} layout="none"><Notebook /></Sequence>
    <Sequence from={fr(SHOTS.s4.at)} durationInFrames={fr(SHOTS.s4.len)} layout="none">
      <When text="Next morning, 9 a.m. class" />
      <Say at={0.2} ko="자!" read="ja!" mean="(Alright…)" left={420} top={420} tail="right" />
    </Sequence>
    <Sequence from={fr(SHOTS.s5.at)} durationInFrames={fr(SHOTS.s5.len)} layout="none"><Flash /></Sequence>
    <Sequence from={fr(SHOTS.s5b.at)} durationInFrames={fr(SHOTS.s5b.len + SHOTS.s5c.len)} layout="none">
      <Meaning />
    </Sequence>
    <Sequence from={fr(SHOTS.s5b.at)} durationInFrames={fr(SHOTS.s5b.len)} layout="none">
      <Zs at={0} x={300} y={900} />
    </Sequence>
    <Sequence from={fr(SHOTS.s6.at)} durationInFrames={fr(SHOTS.s6.len)} layout="none">
      <Say at={0.4} ko="자!" read="ja!" mean="here you go" left={380} top={420} tail="right" />
    </Sequence>
    <Sequence from={fr(SHOTS.s7.at)} durationInFrames={fr(SHOTS.s7.len)} layout="none">
      <Say at={0.35} ko="자!" read="ja!" mean="here you go" small="(sorry!)" left={90} top={560} tail="down" color={ME} />
    </Sequence>
    <Sequence from={fr(SHOTS.s8.at)} durationInFrames={fr(SHOTS.s8.len)} layout="none">
      <Say at={0.2} ko="자!" read="ja!" mean="let's start!" left={420} top={430} tail="right" />
      <Zs at={1.2} x={560} y={1000} />
    </Sequence>
    <Recap />
    {VO.map(([t, id], i) => (
      <Sequence key={`vo${i}`} from={fr(t)} durationInFrames={fr(1.8)}><Audio src={staticFile(`vo/${id}.wav`)} /></Sequence>
    ))}
    {SFX.map(([t, f, v], i) => (
      <Sequence key={i} from={fr(t)} durationInFrames={fr(1.2)}><Audio src={staticFile(`sfx/${f}`)} volume={v} /></Sequence>
    ))}
  </AbsoluteFill>
);

// 표지 — 아침 방 「자!」와 물음(첫 2초와 같은 물음)
export const Cover: React.FC = () => (
  <AbsoluteFill>
    <Img src={staticFile('still/s1.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 65, width: 855, top: 330, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, borderRadius: 48, padding: '26px 56px 34px', boxShadow: '0 10px 28px rgba(0,0,0,0.3)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 56, color: '#6B5A4E' }}>Same Korean sound</div>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 230, color: ME, lineHeight: 1.05 }}>자!</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 64, color: INK }}>4 different moments</div>
      </div>
    </div>
  </AbsoluteFill>
);

// 한 장면 먼저 — 5~7칸만
export const Scene: React.FC = () => (
  <AbsoluteFill>
    <Sequence from={-fr(SCENE.at)} layout="none"><Film /></Sequence>
  </AbsoluteFill>
);
