// LAB 몽골 M87 「노래방」 — M103 Film.tsx의 칸 · 정지 그림 판 · 소리 층 · 위 줄 알약을 가져와 머리 글을 노래방 화면 띠로 바꾸고, 위 칩(예약 곡 · 남은 시간)과 점수판을 더했다.
// 말풍선은 본보기 「온전한 말풍선」(안전선 65 · 920).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, RESERVE, RESERVE_HIDE, RESERVE_ROLL, SAYS, SCENE_FROM, SCENE_TO, SCORE, SFX, TIME_CHIP, TOPLINES, VO } from './data';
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

// 노래방 화면 띠 — 짙은 남색 화면 + 푸른 빛 테 + 아래 받침. 왼쪽 68 · 폭 840 안(안전선 65~920)
const SCREEN = '#101A4A';
const GLOW = '#3FB7FF';
const Screen: React.FC<{ children: React.ReactNode; pad?: string }> = ({ children, pad = '22px 40px 24px' }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
    <div style={{ background: `linear-gradient(180deg, #1B2A6E 0%, ${SCREEN} 100%)`, border: `6px solid ${GLOW}`, borderRadius: 26, padding: pad, boxShadow: `0 0 28px rgba(63,183,255,0.55), 0 14px 26px rgba(0,0,0,0.4)`, textAlign: 'center', maxWidth: 840, boxSizing: 'border-box' }}>{children}</div>
    <div style={{ width: 120, height: 18, background: '#2A2F45', borderRadius: '0 0 10px 10px' }} />
  </div>
);

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})` }}>
      <Screen>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 76, color: '#FFFFFF', lineHeight: 1.12, whiteSpace: 'nowrap', textShadow: `0 0 14px ${GLOW}` }}>{HEAD.ko}</div>
        {HEAD.mn.map((l, i) => (
          <div key={i} style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#BFE7FF', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: i ? 0 : 8 }}>{l}</div>
        ))}
      </Screen>
    </div>
  );
};

// 위 칩 — 왼쪽 위 예약 곡 · 오른쪽 위 남은 시간(앱 단추 자리 x 920을 피한다)
const Chip: React.FC<{ label: string; value: string; left: number; flash?: number; o?: number; bg?: string }> = ({ label, value, left, flash = 0, o = 1, bg = 'rgba(16,26,74,0.9)' }) => (
  <div style={{ position: 'absolute', top: 262, left, opacity: o, display: 'flex', alignItems: 'center', background: bg, border: `4px solid ${GLOW}`, borderRadius: 999, padding: '10px 26px', boxShadow: `0 0 ${10 + 30 * flash}px rgba(63,183,255,${0.4 + 0.5 * flash})`, transform: `scale(${1 + 0.18 * flash})`, transformOrigin: '0% 50%' }}>
    <span style={{ fontFamily: EN, fontWeight: 700, fontSize: 48, color: '#BFE7FF', whiteSpace: 'nowrap' }}>{label}</span>
    <span style={{ fontFamily: EN, fontWeight: 900, fontSize: 56, color: '#FFFFFF', whiteSpace: 'nowrap', marginLeft: 12 }}>{value}</span>
  </div>
);

const Chips: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const out: React.ReactNode[] = [];
  if (t >= RESERVE[0].at && !RESERVE_HIDE.some(([a, b]) => t >= a && t < b) && !(t >= TIME_CHIP.at && t < TIME_CHIP.to)) {
    let n = RESERVE.filter((r) => t >= r.at).slice(-1)[0].n;
    if (t >= RESERVE_ROLL.from && t < RESERVE_ROLL.to) n = Math.round(interpolate(t, [RESERVE_ROLL.from, RESERVE_ROLL.to], [RESERVE_ROLL.a, RESERVE_ROLL.b], clamp));
    const last = RESERVE.filter((r) => t >= r.at).slice(-1)[0].at;
    const flash = interpolate(t, [last, last + 0.15, last + 0.6], [0, 1, 0], clamp) + (t >= RESERVE_ROLL.from ? interpolate(t, [RESERVE_ROLL.to - 0.1, RESERVE_ROLL.to + 0.5], [1, 0], clamp) : 0);
    out.push(<Chip key="r" label="Захиалсан дуу:" value={String(n)} left={80} flash={Math.min(1, flash)} bg={n >= 12 ? 'rgba(170,30,60,0.92)' : undefined} />);
  }
  if (t >= TIME_CHIP.at && t < TIME_CHIP.to) {
    const jumped = t >= TIME_CHIP.jump;
    const blink = jumped ? 1 : 0.45 + 0.55 * Math.abs(Math.cos(t * Math.PI * 3));
    const flash = jumped ? interpolate(t, [TIME_CHIP.jump, TIME_CHIP.jump + 0.15, TIME_CHIP.jump + 0.8], [0, 1, 0], clamp) : 0;
    const o = interpolate(frame, [fr(TIME_CHIP.to) - 5, fr(TIME_CHIP.to)], [1, 0], clamp);
    out.push(<Chip key="t" label="Үлдсэн цаг:" value={`${jumped ? TIME_CHIP.b : TIME_CHIP.a} мин`} left={80} flash={flash} o={blink * o} bg={jumped ? undefined : 'rgba(150,40,40,0.9)'} />);
  }
  return <>{out}</>;
};

// 점수판 — 핵심 장면 위 고요한 자리, 금빛 화면 꼴
const Score: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(SCORE.at) || frame >= fr(SCORE.to)) return null;
  const p = interpolate(frame, [fr(SCORE.at), fr(SCORE.at) + 8], [0, 1], { ...clamp, easing: Easing.out(Easing.back(2.2)) });
  const o = interpolate(frame, [fr(SCORE.to) - 5, fr(SCORE.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: 250, display: 'flex', justifyContent: 'center', opacity: o, transform: `scale(${0.4 + 0.6 * p})` }}>
      <div style={{ background: 'linear-gradient(180deg, #FFE27A 0%, #F2A81D 100%)', border: '8px solid #8A4E00', borderRadius: 34, padding: '6px 70px 14px', boxShadow: '0 0 50px rgba(255,210,80,0.8), 0 16px 30px rgba(0,0,0,0.4)', display: 'flex', alignItems: 'baseline' }}>
        <span style={{ fontFamily: EN, fontWeight: 900, fontSize: 190, color: '#5A2A00', lineHeight: 1 }}>{SCORE.n}</span>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: '#5A2A00', marginLeft: 18 }}>{SCORE.mn}</span>
      </div>
    </div>
  );
};

// 장소 이름 알약 — 위 가운데(Head와 같은 안전선 안 x 68~908), 에스프레소 바탕 + 흰 글씨
const TopLine: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const l = TOPLINES.find((x) => t >= x.at && t < x.to);
  if (!l) return null;
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: 274, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(16,26,74,0.9)', border: `4px solid ${GLOW}`, borderRadius: 999, padding: '12px 28px', maxWidth: 840, boxSizing: 'border-box', boxShadow: '0 10px 20px rgba(0,0,0,0.3)' }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: l.t.length > 26 ? 40 : l.t.length > 20 ? 44 : 52, color: PAPER, whiteSpace: 'nowrap' }}>{l.t}</span>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * (i >= fr(14.9) && i < fr(18.6) ? 0.45 : 1) * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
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
    <Chips />
    <Score />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 100점 핵심 장면(s8) 위에 노래방 화면 띠 카드. 인스타 3:4 격자 y 240~1680 · x 65~920 안
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#0B1030' }}>
    <Img src={staticFile('still/s8.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 68, top: 300, width: 840, display: 'flex', justifyContent: 'center' }}>
      <Screen pad="26px 44px 28px">
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 92, color: '#FFFFFF', lineHeight: 1.1, whiteSpace: 'nowrap', textShadow: `0 0 14px ${GLOW}` }}>노래방 세 마디</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: '#BFE7FF', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 8 }}>Караокед 100 оноо авлаа!</div>
      </Screen>
    </div>
  </AbsoluteFill>
);
