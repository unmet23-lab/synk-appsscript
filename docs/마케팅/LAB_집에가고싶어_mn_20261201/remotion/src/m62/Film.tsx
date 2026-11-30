// LAB 몽골 M62 「집에 가고 싶어」 — 「한입만」(M85) Film.tsx에서 가져와 게이지를 빼고 생각 풍선 · 표 꼬리표 · 장소 띠를 더했다.
// 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고 칸마다 12% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { BAND, CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TAG, THOUGHTS, VO, 생각 } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], [1, 1.12], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 9 * (1 - (t - sk) / 0.4) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {받은샷.has(`vid/${c.vid}`) ? (
        <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: c.flip ? 'scaleX(-1)' : undefined }} />
      ) : (
        <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: c.flip ? 'scaleX(-1)' : undefined }} />
      )}
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c, i) => (
      <Sequence key={i} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 머리 글 — 첫 줄 한국어 크게, 둘째 줄 몽골어 물음(교훈 L02 — 「네 마디」 머리 글 꼴을 쓰지 않는다)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 280, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 90, color: INK, lineHeight: 1.12 }}>{HEAD.l1}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 56, color: INK, lineHeight: 1.18 }}>{HEAD.l2}</div>
      </div>
    </div>
  );
};

// 구름 테두리 — 둥근 네모 둘레를 따라 혹을 잇는다(장면 심사 v1 「생각 풍선이 사진을 붙인 것 같다」 → 둥근 판 대신 구름 꼴)
const cloudPath = (w: number, h: number, r: number) => {
  const m = r * 0.9;
  const pts: [number, number][] = [];
  const seg = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / (r * 1.5)));
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  seg(m, m, w - m, m);
  seg(w - m, m, w - m, h - m);
  seg(w - m, h - m, m, h - m);
  seg(m, h - m, m, m);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i <= pts.length; i++) {
    const [x, y] = pts[i % pts.length];
    d += ` A ${r} ${r} 0 0 1 ${x} ${y}`;
  }
  return d + ' Z';
};

// 생각 풍선 — 구름 꼴 크림 판 안에 서울 원룸 침대 그림(가장자리를 녹여 꿈처럼), 아래에 이름표. 작은 원 둘이 생각하는 몽글 쪽으로(빽빽한 점이 아니다 — 둘뿐)
const Thought: React.FC<{ g: 생각 }> = ({ g }) => {
  const frame = useCurrentFrame();
  if (frame < fr(g.at - 0.24) || frame >= fr(g.to)) return null;
  const p = pop(frame, g.at);
  const t = frame / FPS;
  const bob = Math.sin(t * 2.4) * 6;
  const W = g.크기 + 110;
  const H = g.크기 + (g.이름 ? 150 : 96);
  return (
    <>
      {g.꼬리.map(([x, y], i) => {
        const q = pop(frame, g.at - 0.24 + 0.12 * (g.꼬리.length - 1 - i));
        const s = i ? 26 : 42;
        return <div key={i} style={{ position: 'absolute', left: x - s / 2, top: y - s / 2 + bob * 0.5, width: s, height: s, borderRadius: 999, background: PAPER, border: `5px solid ${INK}`, opacity: Math.min(1, q * 1.5), transform: `scale(${0.6 + 0.4 * q})`, boxShadow: '0 6px 12px rgba(0,0,0,0.3)' }} />;
      })}
      <div style={{ position: 'absolute', left: g.x - 37, top: g.y - 37 + bob, width: W, height: H, opacity: Math.min(1, p * 1.5), transform: `scale(${0.75 + 0.25 * p})`, transformOrigin: '30% 100%' }}>
        <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.35))' }}>
          <path d={cloudPath(W, H, 34)} fill={PAPER} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
        </svg>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 42, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <Img
            src={staticFile('img/bed.jpg')}
            style={{ width: g.크기, height: g.크기 - 30, objectFit: 'cover', display: 'block', filter: 'saturate(0.9) brightness(1.06)', WebkitMaskImage: 'radial-gradient(ellipse at center, black 58%, transparent 78%)', maskImage: 'radial-gradient(ellipse at center, black 58%, transparent 78%)' }}
          />
          {g.이름 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: INK, lineHeight: 1.2, marginTop: 2, whiteSpace: 'nowrap' }}>{g.이름}</div> : null}
        </div>
      </div>
    </>
  );
};

// 표 꼬리표 — 어디 가는 표인지 한 줄
const Tag: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(TAG.at) || frame >= fr(TAG.to)) return null;
  const p = pop(frame, TAG.at);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: TAG.y, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
      <span style={{ display: 'inline-block', background: '#2F4BA0', color: '#fff', fontFamily: EN, fontWeight: 800, fontSize: 52, lineHeight: 1.15, padding: '8px 28px 12px', borderRadius: 999, border: `5px solid ${INK}`, boxShadow: '0 8px 18px rgba(0,0,0,0.35)' }}>{TAG.t}</span>
    </div>
  );
};

// 장소가 바뀌는 칸의 위 띠(교훈 L05)
const Band: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(BAND.at) || frame >= fr(BAND.to)) return null;
  const p = pop(frame, BAND.at);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, textAlign: 'center', opacity: Math.min(1, p * 1.5) }}>
      <span style={{ display: 'inline-block', background: PAPER, color: INK, fontFamily: EN, fontWeight: 800, fontSize: 56, lineHeight: 1.2, padding: '10px 30px 14px', borderRadius: 26, border: `5px solid ${INK}`, boxShadow: '0 8px 20px rgba(0,0,0,0.3)' }}>{BAND.t}</span>
    </div>
  );
};

const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  const p2 = pop(frame, END.at + 0.8);
  return (
    <div style={{ position: 'absolute', left: 40, right: 165, top: 270, textAlign: 'center', transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '16px 26px 20px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)', textAlign: 'left' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 52, color: INK, lineHeight: 1.25, whiteSpace: 'nowrap' }}>{END.l1}</div>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 52, color: '#2F4BA0', lineHeight: 1.25, whiteSpace: 'nowrap', opacity: Math.min(1, p2 * 1.5) }}>{END.l2}</div>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 방 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」 */}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={v} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={MASTER * (vol ?? 1)} />
      </Sequence>
    ))}
    {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v * MASTER} />
      </Sequence>
    ))}
  </>
);

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째. 생각 풍선은 그림이라 이름표 없이 둔다.
const SceneThought: React.FC<{ g: 생각 }> = ({ g }) => <Thought g={{ ...g, at: g.at - SCENE_FROM, to: g.to - SCENE_FROM, 이름: '' }} />;
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    {THOUGHTS.filter((g) => g.at >= SCENE_FROM && g.at < SCENE_TO).map((g, i) => <SceneThought key={i} g={g} />)}
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head />
    {THOUGHTS.map((g, i) => <Thought key={i} g={g} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Tag />
    <Band />
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
