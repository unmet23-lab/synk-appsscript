// LAB 몽골 M103 「꿀잠」 — M80 Film.tsx의 칸 · 정지 그림 판 · 소리 층 · 위 줄 알약을 가져와 머리 글을 호박색 꿀단지 라벨(나무 뚜껑 띠 + 둥근 호박 라벨)로 바꿨다.
// 말풍선은 본보기 「온전한 말풍선」(안전선 65 · 920).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FFFFFF';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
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

// 꿀단지 라벨 — 위 나무 뚜껑 띠 + 호박색 둥근 라벨(크림 글씨). 왼쪽 68 · 폭 840 안(안전선 65~920)
const AMBER = '#E39A1E';
const AMBER_EDGE = '#8A5200';
const LID = '#B07A47';
const LID_EDGE = '#5E3B1C';

const Jar: React.FC<{ children: React.ReactNode; pad?: string }> = ({ children, pad = '26px 44px 26px' }) => (
  <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
    {/* 나무 뚜껑 띠 */}
    <div style={{ width: '86%', height: 30, borderRadius: 14, background: `linear-gradient(180deg, #C8935E 0%, ${LID} 60%, #94603A 100%)`, border: `4px solid ${LID_EDGE}`, marginBottom: -8, zIndex: 1, boxShadow: '0 6px 10px rgba(0,0,0,0.25)' }} />
    {/* 호박색 라벨 */}
    <div style={{ position: 'relative', background: `radial-gradient(ellipse at 30% 20%, #F7C25A 0%, ${AMBER} 55%, #C27510 100%)`, border: `5px solid ${AMBER_EDGE}`, borderRadius: 60, padding: pad, boxShadow: '0 14px 26px rgba(0,0,0,0.34), inset 0 -10px 0 rgba(0,0,0,0.12)', textAlign: 'center', maxWidth: 840, boxSizing: 'border-box' }}>
      <div style={{ position: 'absolute', left: '10%', top: 12, width: 120, height: 22, borderRadius: '50%', background: 'rgba(255,255,255,0.32)', transform: 'rotate(-10deg)' }} />
      {children}
    </div>
  </div>
);

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  // 꿀 방울처럼 처음 0.4초 아래로 살짝 늘었다 돌아온다
  const t = frame / FPS;
  const drip = t < 0.4 ? 1 + 0.04 * Math.sin((Math.PI * t) / 0.4) : 1;
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px) scaleY(${drip})`, transformOrigin: '50% 0%' }}>
      <Jar>
        <div style={{ position: 'relative', fontFamily: KO, fontWeight: 900, fontSize: 78, color: '#3A1F05', lineHeight: 1.12, whiteSpace: 'nowrap' }}>{HEAD.ko}</div>
        <div style={{ position: 'relative', fontFamily: EN, fontWeight: 800, fontSize: 46, color: '#FFF6DD', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 6, textShadow: '0 3px 0 rgba(0,0,0,0.25)' }}>{HEAD.mn}</div>
      </Jar>
    </div>
  );
};

// 장소 이름 알약 — 위 가운데(오른쪽 앱 단추 자리를 피해 -48px), 에스프레소 바탕 + 흰 글씨
const TopLine: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const l = TOPLINES.find((x) => t >= x.at && t < x.to);
  if (!l) return null;
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 274, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(43,27,18,0.88)', borderRadius: 999, padding: '14px 40px', boxShadow: '0 10px 20px rgba(0,0,0,0.3)' }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: l.t.length > 20 ? 50 : 56, color: PAPER, whiteSpace: 'nowrap' }}>{l.t}</span>
      </div>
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
    <TopLine />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 꿀 베개에 붙은 핵심 장면(s5) 위에 꿀단지 라벨 카드. 인스타 3:4 격자 y 240~1680 · x 65~920 안(y 275~560)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s5.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 68, top: 300, width: 840, display: 'flex', justifyContent: 'center' }}>
      <Jar pad="30px 48px 30px">
        <div style={{ position: 'relative', fontFamily: KO, fontWeight: 900, fontSize: 96, color: '#3A1F05', lineHeight: 1.1, whiteSpace: 'nowrap' }}>꿀잠?!</div>
        <div style={{ position: 'relative', fontFamily: EN, fontWeight: 800, fontSize: 46, color: '#FFF6DD', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 8, textShadow: '0 3px 0 rgba(0,0,0,0.25)' }}>Зөгийн бал түрхээд унтах уу?</div>
      </Jar>
    </div>
  </AbsoluteFill>
);
