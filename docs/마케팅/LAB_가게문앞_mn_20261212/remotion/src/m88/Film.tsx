// LAB 몽골 M88 「가게 문 앞」 — M87 「노래방」 Film.tsx의 칸 · 소리 층을 가져와 위 카드와 칩을 이 편의 무대에 맞췄다.
// 글은 모두 가로 68~908 · 아래 1402 안. 등장 움직임은 1배를 넘지 않는다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { ANSWERS, CHIPS, COVER, Cut, CUTS, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 글꼴뒤, 말풍선, 맞춤 } from './말풍선';

export { FPS };
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const BACK = '#1d1712';

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const z = c.zoom * interpolate(frame, [0, fr(c.len)], [1, 1.04], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox}% ${c.oy}%` }}>
      <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c) => (
      <Sequence key={c.vid} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 들고 나는 움직임 — 왼쪽 가운데를 축으로 1배까지만
const 드나듦 = (frame: number, at: number, to: number): React.CSSProperties => {
  const p = interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(frame, [fr(to) - 5, fr(to)], [1, 0], clamp);
  return { opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: '0% 50%' };
};

// 나무 문패 — 짙은 월넛 판 · 크림 테 · 앰버 줄
const ANSWER = '#8A1538';
const CREAM = '#F5E6D3';
const AMBER = '#F59E0B';
const Card: React.FC<{ eyebrow: string; title: string[]; size: number; badge?: string; sub?: string[] }> = ({ eyebrow, title, size, badge, sub }) => {
  const 자리 = 752;
  const 부제 = sub ? Math.min(...sub.map((t) => 맞춤(t, 'ko', '700', 46, 자리))) : 0;
  return (
    <div style={{ width: 840, boxSizing: 'border-box', background: 'rgba(43,27,18,0.92)', border: `5px solid ${CREAM}`, borderRadius: 28, padding: '22px 38px 26px', textAlign: 'center', boxShadow: '0 8px 16px rgba(0,0,0,0.38)', whiteSpace: 'pre' }}>
      <div style={{ fontFamily: KO, fontWeight: 700, fontSize: 맞춤(eyebrow, 'ko', '700', 36, 자리), color: AMBER, lineHeight: 1.25 }}>{eyebrow}</div>
      <div style={{ width: 96, height: 5, borderRadius: 3, background: AMBER, margin: '10px auto 12px' }} />
      {title.map((t) => (
        <div key={t} style={{ fontFamily: EN, fontWeight: 800, fontSize: 맞춤(t, 'en', '800', size, 자리), color: CREAM, lineHeight: 1.18 }}>{t}</div>
      ))}
      {badge ? <div style={{ display: 'inline-block', marginTop: 16, background: CREAM, color: '#2B1B12', borderRadius: 12, padding: '6px 24px 8px', fontFamily: KO, fontWeight: 800, fontSize: 40, lineHeight: 1.2 }}>{badge}</div> : null}
      {sub ? (
        <div style={{ marginTop: 16 }}>
          {sub.map((t) => <div key={t} style={{ fontFamily: KO, fontWeight: 700, fontSize: 부제, color: '#FFFFFF', lineHeight: 1.28 }}>{t}</div>)}
        </div>
      ) : null}
    </div>
  );
};

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, ...드나듦(frame, HEAD.at, HEAD.to) }}>
      <Card eyebrow={HEAD.eyebrow} title={HEAD.title} size={60} badge={HEAD.badge} />
    </div>
  );
};

// 위 첫째 줄 — 때와 곳
const 칩최대 = 640;
const StatusChip: React.FC = () => {
  const frame = useCurrentFrame();
  const c = CHIPS.find((x) => frame >= fr(x.at) && frame < fr(x.to));
  if (!c) return null;
  return (
    <div style={{ position: 'absolute', left: 68, top: 278, height: 72, maxWidth: 칩최대, boxSizing: 'border-box', display: 'flex', alignItems: 'center', background: c.bg, border: `4px solid ${c.line}`, borderRadius: 20, padding: '0 26px', boxShadow: '0 5px 10px rgba(0,0,0,0.28)', ...드나듦(frame, c.at, c.to) }}>
      <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 맞춤(c.t, 'en', '800', 46, 칩최대 - 60), color: c.ink, lineHeight: 1, whiteSpace: 'pre' }}>{c.t}</span>
    </div>
  );
};

// 위 둘째 줄 — 묻는 말에 돌아온 답
const AnswerChip: React.FC = () => {
  const frame = useCurrentFrame();
  const a = ANSWERS.find((x) => frame >= fr(x.at) && frame < fr(x.to));
  if (!a) return null;
  const 이름끝 = a.t.indexOf(' · ');
  return (
    <div style={{ position: 'absolute', left: 68, top: 362, height: 72, maxWidth: 760, boxSizing: 'border-box', display: 'flex', alignItems: 'center', background: '#FFF8EC', border: `4px solid ${ANSWER}`, borderRadius: 20, padding: '0 26px', boxShadow: '0 5px 10px rgba(0,0,0,0.28)', ...드나듦(frame, a.at, a.to) }}>
      <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 맞춤(a.t, 'ko', '800', 46, 700), color: '#2B1B12', lineHeight: 1, whiteSpace: 'pre' }}>
        <span style={{ color: ANSWER }}>{a.t.slice(0, 이름끝)}</span>
        {a.t.slice(이름끝)}
      </span>
    </div>
  );
};

// 배경 음악 — 말할 때 0.10, 말이 없을 때 0.18. 0.3초에 걸쳐 오르내리고 끝 0.5초에 0으로 닫는다
const 음악크기 = (frame: number) => {
  const t = frame / FPS;
  const 말 = Math.max(0, ...VO.map(([at, , len]) => interpolate(t, [at - 0.3, at, at + len, at + len + 0.3], [0, 1, 1, 0], clamp)));
  const 끝 = interpolate(frame, [fr(FILM) - 15, fr(FILM) - 1], [1, 0], clamp);
  return (0.18 - 0.08 * 말) * 끝;
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={음악크기} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={1.0} />
      </Sequence>
    ))}
    {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v} />
      </Sequence>
    ))}
  </>
);

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Cuts />
    <글꼴뒤>
      <Head />
      <StatusChip />
      <AnswerChip />
      {SAYS.map((s) => <말풍선 key={s.at} w={s} />)}
    </글꼴뒤>
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 글은 위 카드에만 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Img src={staticFile(COVER.still)} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
    <글꼴뒤>
      <div style={{ position: 'absolute', left: 68, width: 840, top: COVER.top }}>
        <Card eyebrow={COVER.eyebrow} title={COVER.title} size={92} sub={COVER.sub} />
      </div>
    </글꼴뒤>
  </AbsoluteFill>
);
