// LAB 몽골 M80 「이모 아니에요」 — M74 Film.tsx의 칸 · 정지 그림 판 · 소리 층을 가져와 머리 글을 빨간 둥근 호출벨(돔 + 어두운 받침 + 흰 글씨)로 바꾸고,
// M73의 장소 이름 알약(TopLine)을 더했다. 말풍선은 본보기 「온전한 말풍선」(안전선 65 · 920).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FFFFFF';
const CREAM = '#FFF3C4';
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

// 빨간 둥근 호출벨 — 위 꼭지 단추 + 빨간 돔(흰 글씨) + 어두운 받침. 왼쪽 68 · 폭 840 안(안전선 65~920)
const BELL = '#D7262B';
const BELL_EDGE = '#8E1218';
const BELL_SHINE = 'rgba(255,255,255,0.28)';
const BASE = '#2A2422';
const BASE_EDGE = '#141010';

const Bell: React.FC<{ children: React.ReactNode; pad?: string }> = ({ children, pad = '34px 40px 20px' }) => (
  <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
    {/* 꼭지 단추 */}
    <div style={{ width: 70, height: 22, borderRadius: '35px 35px 6px 6px', background: '#B8B2AC', border: `4px solid ${BASE_EDGE}`, marginBottom: -6, zIndex: 1 }} />
    {/* 돔 */}
    <div style={{ position: 'relative', background: `radial-gradient(ellipse at 35% 18%, #F0474B 0%, ${BELL} 55%, #B11A20 100%)`, border: `5px solid ${BELL_EDGE}`, borderRadius: '260px 260px 30px 30px / 150px 150px 30px 30px', padding: pad, boxShadow: 'inset 0 -10px 0 rgba(0,0,0,0.16)', textAlign: 'center', maxWidth: 830, boxSizing: 'border-box' }}>
      <div style={{ position: 'absolute', left: '16%', top: 14, width: 110, height: 26, borderRadius: '50%', background: BELL_SHINE, transform: 'rotate(-14deg)' }} />
      {children}
    </div>
    {/* 받침 */}
    <div style={{ alignSelf: 'stretch', height: 26, marginTop: -4, background: BASE, border: `4px solid ${BASE_EDGE}`, borderRadius: 14, boxShadow: '0 14px 24px rgba(0,0,0,0.36)' }} />
  </div>
);

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  // 딩 — 처음 0.4초 동안 돔이 살짝 눌렸다 튄다
  const t = frame / FPS;
  const ding = t < 0.4 ? 1 - 0.04 * Math.sin((Math.PI * t) / 0.4) : 1;
  return (
    <div style={{ position: 'absolute', left: 68, top: HEAD.top, opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px) scaleY(${ding})`, transformOrigin: '50% 100%' }}>
      <Bell>
        {HEAD.lines.map((line, i) => (
          <div key={i} style={{ position: 'relative', fontFamily: EN, fontWeight: 800, fontSize: 48, color: PAPER, lineHeight: 1.18, whiteSpace: 'nowrap', textShadow: '0 3px 0 rgba(0,0,0,0.22)' }}>{line}</div>
        ))}
      </Bell>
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

// 표지 — 우유가 넘치는 핵심 장면(s3) 위에 빨간 둥근 호출벨 카드. 인스타 3:4 격자 y 240~1680 · x 65~920 안(y 275~560)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s3.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 68, top: 275, width: 840, display: 'flex', justifyContent: 'center' }}>
      <Bell pad="34px 44px 22px">
        <div style={{ position: 'relative', fontFamily: KO, fontWeight: 900, fontSize: 86, color: PAPER, lineHeight: 1.1, whiteSpace: 'nowrap', textShadow: '0 4px 0 rgba(0,0,0,0.22)' }}>이모~?!</div>
        <div style={{ position: 'relative', fontFamily: EN, fontWeight: 800, fontSize: 44, color: CREAM, lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 8 }}>Солонгост хүн бүр «имо» биш</div>
      </Bell>
    </div>
  </AbsoluteFill>
);
