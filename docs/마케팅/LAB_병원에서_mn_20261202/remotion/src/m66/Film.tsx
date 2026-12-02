// LAB 몽골 M66 「병원에서 네 마디」 — M62 「집에 가고 싶어」 Film.tsx의 칸 · 소리 층을 가져와 머리 글 · 끝 줄을 접수표로 바꿨다.
// 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const SLIP = '#FFFDF5';
const NAVY = '#2F4BA0';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 9 * (1 - (t - sk) / 0.4) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {c.dy ? (
        <>
          {/* 그림을 아래로 내리고(말풍선 자리) 위 빈 벽은 같은 그림을 뒤집어 잇는다 */}
          <AbsoluteFill style={{ transform: `translateY(${c.dy - 1920}px) scaleY(-1)` }}><Shot c={c} /></AbsoluteFill>
          <AbsoluteFill style={{ transform: `translateY(${c.dy}px)` }}><Shot c={c} /></AbsoluteFill>
        </>
      ) : (
        <Shot c={c} />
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

// 접수표 — 크림 종이에 왼쪽 쪽빛 띠. 여는 칸(무엇을 얻나)과 끝 칸(네 마디)이 짝이다(교훈 L02 — 흰 가운데 상자 · 노란 쪽지 · 뷰파인더가 아닌 꼴)
const Slip: React.FC<{ p: number; o?: number; top: number; children: React.ReactNode }> = ({ p, o = 1, top, children }) => (
  <div style={{ position: 'absolute', left: 66, top, opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -60}px) rotate(-1.2deg)`, transformOrigin: '0% 0%' }}>
    <div style={{ display: 'flex', background: SLIP, borderRadius: 14, border: `5px solid ${INK}`, overflow: 'hidden', boxShadow: '0 12px 24px rgba(0,0,0,0.32)' }}>
      <div style={{ width: 34, background: NAVY, borderRight: `5px solid ${INK}` }} />
      <div style={{ padding: '18px 30px 22px 26px' }}>{children}</div>
    </div>
  </div>
);

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame >= fr(HEAD.to)) return null;
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <Slip p={1} o={o} top={290}>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 72, color: INK, lineHeight: 1.14, whiteSpace: 'pre' }}>{HEAD.l1}</div>
      {HEAD.l2.map((t) => (
        <div key={t} style={{ fontFamily: EN, fontWeight: 800, fontSize: 56, color: NAVY, lineHeight: 1.2, whiteSpace: 'pre' }}>{t}</div>
      ))}
    </Slip>
  );
};

const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  return (
    <Slip p={pop(frame, END.at)} top={290}>
      {END.줄.map((t, i) => (
        <div key={i} style={{ fontFamily: KO, fontWeight: 900, fontSize: 62, color: i ? NAVY : INK, lineHeight: 1.25, whiteSpace: 'pre', opacity: i ? Math.min(1, pop(frame, END.at + 0.9) * 1.5) : 1 }}>{t}</div>
      ))}
    </Slip>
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

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 물건 넷을 얹고 굳은 몽글 위에 접수표(얻는 것). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    {/* 그림을 260px 내리고 위 빈 벽은 같은 그림을 뒤집어 잇는다(민무늬 벽이라 이음매가 없다) */}
    <Img src={staticFile('still/h8.jpg')} style={{ position: 'absolute', left: 0, top: 260 - 1920, width: 1080, height: 1920, transform: 'scaleY(-1)' }} />
    <Img src={staticFile('still/h8.jpg')} style={{ position: 'absolute', left: 0, top: 260, width: 1080, height: 1920 }} />
    <Slip p={1} top={300}>
      {['Эмчид хэлэх', '4 хэллэг'].map((t) => (
        <div key={t} style={{ fontFamily: EN, fontWeight: 800, fontSize: 104, color: INK, lineHeight: 1.1, whiteSpace: 'pre' }}>{t}</div>
      ))}
    </Slip>
  </AbsoluteFill>
);
