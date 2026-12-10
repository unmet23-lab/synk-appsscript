// LAB 몽골 M90 「한국 약국에서 감기 걸렸을 때」 — 민트 약봉투 꼴 머리 글
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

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
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.09], { ...clamp, easing: Easing.inOut(Easing.quad) });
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

// 민트 약봉투 꼴 머리 글 (종이 약봉투 위 접선 + 깨끗한 민트 띠, 이모지 없음)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px)` }}>
      <div style={{ background: '#F4FCF9', border: '5px solid #2A8B73', borderRadius: 22, padding: '16px 34px 20px', boxShadow: '0 12px 22px rgba(0,0,0,0.28)', textAlign: 'center', maxWidth: 830 }}>
        <div style={{ borderBottom: '3px dashed rgba(42,139,115,0.45)', paddingBottom: 8, marginBottom: 10, fontFamily: EN, fontWeight: 900, fontSize: 48, color: '#17594A', lineHeight: 1.15 }}>{HEAD.l1}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: '#2B1B12', lineHeight: 1.18 }}>{HEAD.l2}</div>
      </div>
    </div>
  );
};

const TopLine: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const l = TOPLINES.find((x) => t >= x.at && t < x.to);
  if (!l) return null;
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: 290, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})` }}>
      <div style={{ background: 'rgba(18,72,59,0.96)', border: '3px solid #C6EFE3', borderRadius: 999, padding: '14px 36px', boxShadow: '0 8px 18px rgba(0,0,0,0.28)' }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 42, color: '#FFFFFF', whiteSpace: 'nowrap' }}>{l.t}</span>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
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

export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2b28' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2b28' }}>
    <Cuts />
    <Head />
    <TopLine />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2b28' }}>
    <Img src={staticFile('still/s10.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 65, width: 855, top: 310, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: '#F4FCF9', border: '6px solid #2A8B73', borderRadius: 26, padding: '22px 38px 24px', boxShadow: '0 14px 26px rgba(0,0,0,0.34)', textAlign: 'center', maxWidth: 830 }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 82, color: '#17594A', lineHeight: 1.12, whiteSpace: 'nowrap' }}>감기약 주세요!</div>
        <div style={{ borderTop: '3px dashed rgba(42,139,115,0.45)', margin: '12px 10px' }} />
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: '#2B1B12', lineHeight: 1.24 }}>Ханиад хүрвэл<br />эмийн санд юу гэх вэ?</div>
      </div>
    </div>
  </AbsoluteFill>
);
