// LAB 몽골 M83 「친구가 힘들 때 먹구름 걷어 주는 말」 — 밤하늘 달구름 꼬리표 머리 글 + TOPIK 폰 알림 카드
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, PHONE_NOTICE, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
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

// 밤하늘 달구름 꼬리표 머리 글 (이모지 없이 깔끔한 초승달 SVG + 짙은 밤하늘 띠)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px)` }}>
      <div style={{ background: 'linear-gradient(135deg, #16213E 0%, #243665 100%)', border: '4px solid #F7D774', borderRadius: '34px 34px 28px 28px', padding: '18px 36px 20px', boxShadow: '0 14px 26px rgba(0,0,0,0.45)', textAlign: 'center', maxWidth: 830, position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
          <svg width="38" height="38" viewBox="0 0 36 36"><path d="M24 6A13 13 0 1 0 30 25A10 10 0 1 1 24 6Z" fill="#FFE680" /></svg>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: '#FFFDF5', lineHeight: 1.15 }}>{HEAD.l1}</div>
        </div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#FFE680', lineHeight: 1.18, marginTop: 4 }}>{HEAD.l2}</div>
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
  const top = t < 2.5 ? 470 : l.tone === 'clear' ? 1480 : 300;
  const border = l.tone === 'turn' ? '#FF9A8B' : '#A7C7E7';
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})` }}>
      <div style={{ background: 'rgba(18,27,52,0.88)', border: `3px solid ${border}`, borderRadius: 999, padding: '10px 32px', boxShadow: '0 8px 18px rgba(0,0,0,0.34)' }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 42, color: '#FFFFFF', whiteSpace: 'nowrap' }}>{l.t}</span>
      </div>
    </div>
  );
};

const PhoneNotice: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (t < PHONE_NOTICE.at || t >= PHONE_NOTICE.to) return null;
  const p = pop(frame, PHONE_NOTICE.at);
  const o = interpolate(frame, [fr(PHONE_NOTICE.to) - 4, fr(PHONE_NOTICE.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: 640, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.6) * o, transform: `scale(${0.86 + 0.14 * p})` }}>
      <div style={{ background: '#FFF9F7', border: '5px solid #D92D20', borderRadius: 28, padding: '20px 36px', boxShadow: '0 16px 32px rgba(0,0,0,0.45)', textAlign: 'center', maxWidth: 780 }}>
        <div style={{ fontFamily: EN, fontWeight: 900, fontSize: 46, color: '#D92D20', letterSpacing: '0.04em' }}>{PHONE_NOTICE.title}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: '#2B1B12', marginTop: 6 }}>{PHONE_NOTICE.body}</div>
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
  <AbsoluteFill style={{ backgroundColor: '#121826' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#121826' }}>
    <Cuts />
    <Head />
    <TopLine />
    <PhoneNotice />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#121826' }}>
    <Img src={staticFile('still/s11.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 65, width: 855, top: 310, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: 'linear-gradient(135deg, #16213E 0%, #243665 100%)', border: '5px solid #F7D774', borderRadius: 32, padding: '22px 38px 24px', boxShadow: '0 14px 26px rgba(0,0,0,0.45)', textAlign: 'center', maxWidth: 830 }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 80, color: '#FFFDF5', lineHeight: 1.12, whiteSpace: 'nowrap' }}>네 잘못 아니야.</div>
        <div style={{ height: 4, background: 'rgba(247,215,116,0.4)', borderRadius: 2, margin: '12px 10px' }} />
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#FFE680', lineHeight: 1.2 }}>Найз чинь хэцүү үед</div>
      </div>
    </div>
  </AbsoluteFill>
);
