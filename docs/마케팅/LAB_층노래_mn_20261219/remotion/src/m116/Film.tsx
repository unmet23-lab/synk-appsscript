// LAB 몽골 M116 「층 노래」 — 그림층 한 벌 위에 글 네 가지(머리 물음 · 단추 옆 숫자 사다리 · 건물 층 이름표 · 복도 벽에 칠한 층 이름)와 끝 물음을 얹는다.
// 글은 한 색씩만 쓴다: 강철과 하늘 위는 흰색, 크림 벽 위는 벽에 칠한 짙은 갈색.
import React from 'react';
import { AbsoluteFill, Audio, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { FILM, FPS, fr, NUM, SFX, T } from './data';

export type Pack = { lang: string; font: string; head: string[]; reads: string[]; ask: { ko: string; read: string; mean: string } };
export const TOTAL_FRAMES = fr(FILM);
const W = 1080;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const WHITE = '#FFFFFF';
const INK = '#4A2E1B';
const SH = '0 2px 10px rgba(30,14,4,0.6), 0 1px 3px rgba(30,14,4,0.55)';

const 칸 = (t: number) => (Object.entries(T.컷) as [string, number][]).filter(([, s]) => t >= s - 1e-6).pop()?.[0] ?? 'p_wide1';

const Ladder: React.FC<{ p: Pack; t: number; at: number[]; style?: React.CSSProperties }> = ({ p, t, at, style }) => (
  <AbsoluteFill style={style}>
    {NUM.map((ko, i) => {
      if (t < at[i] - 1e-6) return null;
      const [x, y] = T.단추[i];
      const s = interpolate(t - at[i], [0, 0.09, 0.2], [0.8, 1.14, 1], clamp);
      return (
        <div key={ko} style={{ position: 'absolute', left: x + T.단추반지름 * 1.4, top: y - 50, height: 100, display: 'flex', alignItems: 'center', gap: 8, transform: `scale(${s})`, transformOrigin: '0% 50%', whiteSpace: 'nowrap', color: WHITE, textShadow: SH }}>
          <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 66, lineHeight: 1 }}>{ko}</span>
          <span style={{ fontFamily: p.font, fontWeight: 600, fontSize: 46, lineHeight: 1 }}>{p.reads[i]}</span>
        </div>
      );
    })}
  </AbsoluteFill>
);

// 건물 왼쪽 층 이름표 — 그 층 창문이 켜질 때 「1 일」 한 줄이 붙는다. 건물과 함께 천천히 다가간다(읽는 법은 앞뒤 칸에 크게 있어 여기서는 뺀다)
const Floors: React.FC<{ p: Pack; t: number }> = ({ p, t }) => {
  const z = 1 + (0.05 * (t - T.컷.b)) / (T.컷.h1 - T.컷.b);
  return (
    <AbsoluteFill style={{ transform: `translateX(${T.건물옮김}px) scale(${z})`, transformOrigin: `${W / 2}px 300px` }}>
      {NUM.map((ko, i) =>
        t < T.이어1[i] ? null : (
          <div key={ko} style={{ position: 'absolute', right: W - 258, top: T.층[i] - 55, height: 110, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 16, whiteSpace: 'nowrap', color: WHITE, textShadow: SH }}>
            <span style={{ fontFamily: p.font, fontWeight: 600, fontSize: 54, lineHeight: 1 }}>{i + 1}</span>
            <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 84, lineHeight: 1 }}>{ko}</span>
          </div>
        ),
      )}
    </AbsoluteFill>
  );
};

// 복도 벽에 칠한 층 이름 — 한국 아파트 층 표시처럼 벽에 큰 글씨
const FloorName: React.FC<{ p: Pack; i: number; ink: string; dy?: number }> = ({ p, i, ink, dy = 0 }) => (
  <div style={{ position: 'absolute', left: 0, width: W, top: 286 + dy, display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: 30, color: ink, whiteSpace: 'nowrap', textShadow: ink === WHITE ? SH : 'none', mixBlendMode: ink === WHITE ? 'normal' : 'multiply' }}>
    <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 210, lineHeight: 1 }}>{NUM[i]}</span>
    <span style={{ fontFamily: p.font, fontWeight: 700, fontSize: 96, lineHeight: 1 }}>{p.reads[i]}</span>
  </div>
);

const Texts: React.FC<{ p: Pack }> = ({ p }) => {
  const t = useCurrentFrame() / FPS;
  const k = 칸(t);
  const out: React.ReactNode[] = [];
  if (k === 'p_wide1' && t < 2.4) {
    out.push(
      <div key="head" style={{ position: 'absolute', left: 0, width: W, top: 274, textAlign: 'center', color: WHITE, textShadow: SH, opacity: interpolate(t, [2.2, 2.4], [1, 0], clamp), fontFamily: p.font, fontWeight: 700, fontSize: 66, lineHeight: 1.22 }}>
        {p.head.map((l) => (
          <div key={l}>{l}</div>
        ))}
      </div>,
    );
  }
  if (k.startsWith('p_')) {
    const z = 1.62 + 0.05 * (t - T.컷.p_close);
    const c = T.p_close;
    out.push(<Ladder key="lad" p={p} t={t} at={T.끊어1} style={k === 'p_close' ? { transform: `translate(${c.tx - z * c.cx}px, ${c.ty - z * c.cy}px) scale(${z})`, transformOrigin: '0 0' } : undefined} />);
  }
  if (k === 'b') out.push(<Floors key="fl" p={p} t={t} />);
  if (k === 'h1' || k === 'h2' || k === 'n' || k === 'x') {
    const [처음, 끝] = { h1: [0, 3], n: [4, 5], h2: [6, 8], x: [9, 9] }[k] as [number, number]; // 칸마다 부르는 층만 — 다음 층 이름이 앞 칸에 먼저 뜨지 않게
    const i = T.끊어2.reduce((m, s, j) => (t >= s - 0.22 && j > 처음 && j <= 끝 ? j : m), 처음);
    const 벽칠 = k === 'h1' || k === 'x'; // 가까운 칸(노야 얼굴 · 7~9층)은 강철 위라 흰 글
    if (t >= T.끊어2[i] - (k === 'n' ? 0.02 : 0.22)) out.push(<FloorName key={`f${i}`} p={p} i={i} ink={벽칠 ? INK : WHITE} dy={k === 'h2' ? 196 : k === 'x' ? -14 : 0} />);
  }
  if (k === 't') out.push(<Ladder key="lad2" p={p} t={t} at={T.이어2} />);
  if (k === 'c' && t >= T.물음[0] - 0.02) {
    const u = interpolate(t - T.컷.c, [0.4, 2.0], [0, 1], clamp);
    const z = 1 + 0.03 * u * u * (3 - 2 * u); // 벽에 칠한 글이라 벽과 함께 다가온다(편조립.py 끝 칸과 같은 값)
    out.push(
      <div key="ask" style={{ position: 'absolute', left: 0, width: W, top: 0, height: 1920, transform: `scale(${z})`, transformOrigin: '540px 1920px', textAlign: 'center', color: INK, mixBlendMode: 'multiply', whiteSpace: 'nowrap' }}>
        <div style={{ position: 'absolute', left: 0, width: W, top: 310 }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 128, lineHeight: 1.06, letterSpacing: '-0.03em' }}>{p.ask.ko}</div>
          <div style={{ fontFamily: p.font, fontWeight: 700, fontSize: 57, lineHeight: 1.2, marginTop: 8 }}>{p.ask.mean}</div>
        </div>
      </div>,
    );
  }
  return <>{out}</>;
};

export const Film: React.FC<{ p: Pack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#3a2618' }}>
    <OffthreadVideo src={staticFile('vid/film.mp4')} muted style={{ width: '100%', height: '100%' }} />
    <Texts p={p} />
    <Audio src={staticFile('song.wav')} volume={(f) => 1.35 * interpolate(f, [TOTAL_FRAMES - 14, TOTAL_FRAMES], [1, 0.15], clamp)} />
    {SFX.map(([t, f, v], i) => (
      <Sequence key={i} from={fr(t)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

// 표지 — 노야가 들킨 장면(21초, Still은 1fps라 trimBefore가 곧 초다), 벽에 머리 물음. 글은 표지 안전선(가로 65~920 · 세로 269~1428) 안
export const Cover: React.FC<{ p: Pack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#3a2618' }}>
    <OffthreadVideo src={staticFile('vid/film.mp4')} muted trimBefore={21} style={{ width: '100%', height: '100%' }} />
    <div style={{ position: 'absolute', left: 0, width: W, top: 286, textAlign: 'center', color: INK, mixBlendMode: 'multiply', fontFamily: p.font, fontWeight: 800, fontSize: 94, lineHeight: 1.14, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
      {p.head.map((l) => (
        <div key={l}>{l}</div>
      ))}
    </div>
  </AbsoluteFill>
);
