// LAB 몽골 M91 「시장에서 세 마디」 — M99 「케이크 살 때 네 마디」 Film.tsx의 칸 · 소리 층을 가져와 위 카드와 칩을 눈 오는 겨울 전통시장(호박 · 앰버)에 맞췄다.
// 글은 모두 가로 68~908 · 위 274 · 아래 1410 안. 등장 움직임은 1배를 넘지 않는다. 표지는 정지 그림만 써서 vid가 비어 있어도 그려진다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { ANSWERS, CHIPS, COVER, Cut, CUTS, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { FontGate, SpeechBubble, 맞춤 } from './말풍선';

export { FPS };
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const BACK = '#2a2018';

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const d = interpolate(frame, [0, fr(c.len)], [1, 1 + (c.drift ?? 0.04)], { ...clamp, easing: Easing.inOut(Easing.quad) });
  // 바깥은 다가가는 움직임(1배 이상이라 빈 가장자리가 생기지 않는다), 안은 고정 확대
  return (
    <AbsoluteFill style={{ transform: `scale(${d})`, transformOrigin: `${c.ox}% ${c.dy ?? c.oy}%` }}>
      <AbsoluteFill style={{ transform: `scale(${c.zoom})`, transformOrigin: `${c.ox}% ${c.oy}%` }}>
        <OffthreadVideo src={staticFile(`vid/${c.vid}`)} startFrom={c.from ? fr(c.from) : undefined} muted playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c) => (
      <Sequence key={`${c.at}-${c.vid}`} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 들고 나는 움직임 — 옆으로는 움직이지 않고 위에서 8px 내려앉기만 한다(모든 프레임에서 x >= 68)
const 드나듦 = (frame: number, at: number, to: number): React.CSSProperties => {
  const p = interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(frame, [fr(to) - 5, fr(to)], [1, 0], clamp);
  return { opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${-8 * (1 - p)}px)` };
};

// 겨울 전통시장 — 크림 종이 · 위 줄은 호박 앰버 · 붕어빵 주황 · 꿀빛 노랑
const AMBER = '#B45309';
const ORANGE = '#D97706';
const HONEY = '#F59E0B';
const TEXT = '#451A03';
const Card: React.FC<{ eyebrow: string; title: string[]; size: number; sub?: string[] }> = ({ eyebrow, title, size, sub }) => {
  const 자리 = 752;
  const 부제 = sub ? Math.min(...sub.map((t) => 맞춤(t, 'ko', '700', 44, 자리))) : 0;
  return (
    <div style={{ width: 840, boxSizing: 'border-box', background: '#FFFBF2', border: `4px solid ${AMBER}`, borderRadius: 24, overflow: 'hidden', textAlign: 'center', boxShadow: '0 8px 16px rgba(0,0,0,0.32)', whiteSpace: 'pre' }}>
      <div style={{ height: 16, background: `linear-gradient(90deg, ${AMBER} 0 56%, ${ORANGE} 56% 84%, ${HONEY} 84% 100%)` }} />
      <div style={{ padding: '14px 38px 20px' }}>
        <div style={{ fontFamily: KO, fontWeight: 700, fontSize: 맞춤(eyebrow, 'ko', '700', 36, 자리), color: AMBER, lineHeight: 1.25, marginBottom: 6 }}>{eyebrow}</div>
        {title.map((t) => (
          <div key={t} style={{ fontFamily: EN, fontWeight: 800, fontSize: 맞춤(t, 'en', '800', size, 자리), color: TEXT, lineHeight: 1.16 }}>{t}</div>
        ))}
        {sub ? (
          <div style={{ marginTop: 10 }}>
            {sub.map((t) => <div key={t} style={{ fontFamily: KO, fontWeight: 700, fontSize: 부제, color: ORANGE, lineHeight: 1.25 }}>{t}</div>)}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, ...드나듦(frame, HEAD.at, HEAD.to) }}>
      <Card eyebrow={HEAD.eyebrow} title={HEAD.title} size={60} />
    </div>
  );
};

// 위 첫째 줄 — 때와 곳
// 글자 인식이 칩 테두리 · 그림자까지 묶어 왼쪽 끝을 13px쯤 더 왼쪽으로 읽어(68 → 55) 안전선 65에 걸렸다. 프레임에 따라 23px까지 벌어져 88에 둔다
const 칩왼 = 88;
const 칩최대 = 760;
const StatusChip: React.FC = () => {
  const frame = useCurrentFrame();
  const c = CHIPS.find((x) => frame >= fr(x.at) && frame < fr(x.to));
  if (!c) return null;
  return (
    <div style={{ position: 'absolute', left: 칩왼, top: 276, height: 72, maxWidth: 칩최대, boxSizing: 'border-box', display: 'flex', alignItems: 'center', background: c.bg, border: `4px solid ${c.line}`, borderRadius: 20, padding: '0 26px', boxShadow: '0 5px 10px rgba(0,0,0,0.28)', ...드나듦(frame, c.at, c.to) }}>
      <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 맞춤(c.t, 'en', '800', 46, 칩최대 - 60), color: c.ink, lineHeight: 1, whiteSpace: 'pre' }}>{c.t}</span>
    </div>
  );
};

// 위 둘째 줄 — 묻는 말에 돌아온 답. 폭은 안전선 안 88~908(820px)이고, 넘치면 한 줄을 지키며 글자를 줄인다
const 답최대 = 820;
const AnswerChip: React.FC = () => {
  const frame = useCurrentFrame();
  const a = ANSWERS.find((x) => frame >= fr(x.at) && frame < fr(x.to));
  if (!a) return null;
  const 이름끝 = a.t.indexOf(' · ');
  return (
    <div style={{ position: 'absolute', left: 칩왼, top: 356, height: 72, maxWidth: 답최대, boxSizing: 'border-box', display: 'flex', alignItems: 'center', background: '#FFF8EC', border: `4px solid ${AMBER}`, borderRadius: 20, padding: '0 26px', boxShadow: '0 5px 10px rgba(0,0,0,0.28)', ...드나듦(frame, a.at, a.to) }}>
      <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 맞춤(a.t, 'ko', '800', 46, 답최대 - 60), color: TEXT, lineHeight: 1, whiteSpace: 'pre' }}>
        {이름끝 < 0 ? a.t : <><span style={{ color: AMBER }}>{a.t.slice(0, 이름끝)}</span>{a.t.slice(이름끝)}</>}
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
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, , rate]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={1.0} playbackRate={rate ?? 1} />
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
    <FontGate>
      <Head />
      <StatusChip />
      <AnswerChip />
      {SAYS.map((s) => <SpeechBubble key={s.at} w={s} />)}
    </FontGate>
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 글은 위 카드에만 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Img src={staticFile(COVER.still)} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${COVER.zoom})`, transformOrigin: `${COVER.ox}% ${COVER.oy}%` }} />
    <FontGate>
      <div style={{ position: 'absolute', left: 68, width: 840, top: COVER.top }}>
        <Card eyebrow={COVER.eyebrow} title={COVER.title} size={70} sub={COVER.sub} />
      </div>
    </FontGate>
  </AbsoluteFill>
);
