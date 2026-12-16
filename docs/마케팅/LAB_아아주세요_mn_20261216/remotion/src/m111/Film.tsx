// LAB 몽골 M111 「아아 주세요!」(12-16) — 꿀잠(M103) Film.tsx의 칸 · 정지 그림 판 · 소리 층을 가져와 머리 글을 겨울 카페 얼음 하늘색 표지판으로 바꿨다.
// 말풍선은 본보기 「온전한 말풍선」(안전선 가로 65 · 920, 세로 269 · 1428).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FFFFFF';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow 4K 반입 전)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖). 받으면 바로 영상으로 그린다
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.still ?? c.vid.replace('.mp4', '')}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const t = useCurrentFrame() / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      <Shot c={c} />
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

// 겨울 카페 얼음 하늘색 표지판 — 짙은 남청 테두리, 위쪽에 서리 띠와 얼음 조각 반짝임. 왼쪽 68 · 폭 840 안(안전선 65~920)
const ICE = '#2B7BB9';
const ICE_EDGE = '#16466E';

const Sign: React.FC<{ children: React.ReactNode; pad?: string }> = ({ children, pad = '22px 40px 22px' }) => (
  <div style={{ position: 'relative', background: `linear-gradient(180deg, #4A97D0 0%, ${ICE} 55%, #226AA2 100%)`, border: `6px solid ${ICE_EDGE}`, borderRadius: 30, padding: pad, boxShadow: '0 14px 26px rgba(0,0,0,0.34), inset 0 -8px 0 rgba(0,0,0,0.1)', textAlign: 'center', maxWidth: 840, boxSizing: 'border-box', overflow: 'hidden' }}>
    {/* 서리 띠 · 얼음 반짝임 */}
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 14, background: 'linear-gradient(180deg, rgba(255,255,255,0.85), rgba(255,255,255,0.25))' }} />
    <div style={{ position: 'absolute', left: '8%', top: 22, width: 26, height: 26, borderRadius: 6, background: 'rgba(255,255,255,0.35)', transform: 'rotate(18deg)' }} />
    <div style={{ position: 'absolute', right: '8%', bottom: 16, width: 20, height: 20, borderRadius: 5, background: 'rgba(255,255,255,0.28)', transform: 'rotate(-14deg)' }} />
    <div style={{ position: 'relative', paddingTop: 8 }}>{children}</div>
  </div>
);

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px)` }}>
      <Sign>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 58, color: PAPER, lineHeight: 1.12, whiteSpace: 'nowrap', textShadow: '0 3px 0 rgba(22,70,110,0.5)' }}>{HEAD.ko}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: '#E8F5FF', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 6, textShadow: '0 3px 0 rgba(0,0,0,0.22)' }}>{HEAD.mn}</div>
      </Sign>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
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
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 얼음컵을 문 장면(s8) 위에 얼음 하늘색 표지판 카드. 인스타 3:4 격자 y 240~1680 · x 65~920 안
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s8.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 68, top: 295, width: 840, display: 'flex', justifyContent: 'center' }}>
      <Sign pad="28px 44px 30px">
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 96, color: PAPER, lineHeight: 1.1, whiteSpace: 'nowrap', textShadow: '0 4px 0 rgba(22,70,110,0.5)' }}>아아 주세요?!</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: '#E8F5FF', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 8, textShadow: '0 3px 0 rgba(0,0,0,0.22)' }}>Өвлийн хүйтэнд мөстэй кофе юу?!</div>
      </Sign>
    </div>
  </AbsoluteFill>
);
