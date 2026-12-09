// LAB 몽골 M78 「교수님 앞에서 '몰라~' 하면?」 — 녹색 칠판 분필 꼴 머리 글 + 맞음/틀림 알약
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, PILLS, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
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

// 녹색 칠판 분필 꼴 머리 글 (0초 훅, 숫자 목차 없음, x 65~920 안전선 안)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px)` }}>
      <div style={{ background: '#1E4A36', border: '8px solid #9E6B3B', borderRadius: 20, padding: '18px 34px 20px', boxShadow: '0 12px 20px rgba(0,0,0,0.38)', textAlign: 'center', maxWidth: 830 }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#FFFDF6', lineHeight: 1.18, letterSpacing: '-0.01em' }}>{HEAD.l1}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#FFE97F', lineHeight: 1.18, marginTop: 4 }}>{HEAD.l2}</div>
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
    <div style={{ position: 'absolute', left: 65, width: 855, top: 235, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})` }}>
      <div style={{ background: 'rgba(30,44,36,0.9)', border: '3px solid #D9C39A', borderRadius: 999, padding: '12px 34px', boxShadow: '0 8px 18px rgba(0,0,0,0.3)' }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: l.t.length > 22 ? 42 : 48, color: '#FFFFFF', whiteSpace: 'nowrap' }}>{l.t}</span>
      </div>
    </div>
  );
};

const PillBar: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const pl = PILLS.find((x) => t >= x.at && t < x.to);
  if (!pl) return null;
  const p = pop(frame, pl.at);
  const o = interpolate(frame, [fr(pl.to) - 4, fr(pl.to)], [1, 0], clamp);
  const bg = pl.tone === 'ok' ? '#0A9A66' : pl.tone === 'no' ? '#D92D20' : '#F4C430';
  const fg = pl.tone === 'warn' ? '#2B1B12' : '#FFFFFF';
  const bd = pl.tone === 'warn' ? '#2B1B12' : '#FFF8EC';
  const fs = pl.t.length > 26 ? 38 : pl.t.length > 18 ? 44 : 50;
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: pl.top ?? 235, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ background: bg, border: `4px solid ${bd}`, borderRadius: 999, padding: '12px 32px', boxShadow: '0 10px 20px rgba(0,0,0,0.32)', maxWidth: 830 }}>
        <span style={{ fontFamily: KO, fontWeight: 800, fontSize: fs, color: fg, whiteSpace: 'nowrap' }}>{pl.t}</span>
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
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head />
    <TopLine />
    <PillBar />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s7.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 65, width: 855, top: 310, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: '#1E4A36', border: '8px solid #9E6B3B', borderRadius: 24, padding: '22px 38px 24px', boxShadow: '0 14px 24px rgba(0,0,0,0.42)', textAlign: 'center', maxWidth: 830 }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 76, color: '#FFFDF6', lineHeight: 1.12, whiteSpace: 'nowrap' }}>잘 모르겠습니다!!</div>
        <div style={{ height: 4, background: 'rgba(255,253,246,0.3)', borderRadius: 2, margin: '12px 10px' }} />
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#FFE97F', lineHeight: 1.2 }}>Багшийн өмнө «몰라» гэвэл?</div>
      </div>
    </div>
  </AbsoluteFill>
);
