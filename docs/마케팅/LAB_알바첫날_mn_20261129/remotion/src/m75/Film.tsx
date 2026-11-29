// LAB 몽골 M75 「알바 첫날 세 마디」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 머리 글 · 위 한 줄 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// M79 「종점이에요」(11-27 15시 회차) Film.tsx에서 가져왔다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN } from '../lib/fonts';
import { BANDS, CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 때)은 그 샷의 시작 그림으로 칸을 메운다 — public/still
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], [1, 1 + (c.push ?? 0.12)], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 9 * (1 - (t - sk) / 0.4) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {받은샷.has(`vid/${c.vid}`) ? (
        <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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

// 머리 글 — 얻는 것을 숫자로 약속한다(장부 머리말 「몽골 편 고르기」 2 · 교훈 L02 — 「… үед хэлэх 4 хэллэг」 꼴을 쓰지 않는다)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const p3 = pop(frame, HEAD.at); // 11-29: 셋째 줄도 함께 띄운다 — 0.45초 늦게 뜨면 1.4초만 보여 읽기에 모자람(화면글검사)
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    // 머리 글은 흰 카드가 아니라 기운 산호색 딱지 — 지난 두 편(한입만 · 드세요)의 위 흰 상자와 꼴을 달리한다(이해 시험 v9 sonnet 9번 「머리 글이 같아 보임」)
    <div style={{ position: 'absolute', left: 65, right: 160, top: 300, textAlign: 'center', opacity: o, transform: `rotate(-3deg) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: '#E5715C', border: '5px solid #FFF6EC', borderRadius: 22, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 900, fontSize: 60, color: '#FFFFFF', lineHeight: 1.14 }}>{HEAD.l1}</div>
        <div style={{ fontFamily: EN, fontWeight: 900, fontSize: 60, color: '#FFFFFF', lineHeight: 1.14 }}>{HEAD.l2}</div>
        {HEAD.l3 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: '#2F4BA0', lineHeight: 1.25, marginTop: 6, opacity: Math.min(1, p3 * 1.5) }}>{HEAD.l3}</div> : null}
      </div>
    </div>
  );
};

// 위 한 줄 — 짙은 띠(어디 · 무슨 일인지 칸 사이를 잇는다)
const Band: React.FC<{ b: { at: number; to: number; t: string; top?: number; safe?: boolean } }> = ({ b }) => {
  const frame = useCurrentFrame();
  if (frame < fr(b.at) || frame >= fr(b.to)) return null;
  const p = pop(frame, b.at);
  return (
    <div style={{ position: 'absolute', left: b.safe ? 65 : 0, right: b.safe ? 160 : 0, top: b.top ?? 285, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * -12}px)` }}>
      <div style={{ display: 'inline-block', background: 'rgba(28,24,40,0.86)', border: '4px solid #FFF8EC', borderRadius: 22, padding: '10px 30px 14px', fontFamily: EN, fontWeight: 800, fontSize: b.safe ? ([...b.t].length > 26 ? 42 : 48) : 54, color: '#FFF8EC', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{b.t}</div>
    </div>
  );
};

const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  return (
    // 끝 줄은 위 흰 카드가 아니라 몽글 위의 기운 산호색 딱지로 — 지난 두 편(한입만 · 드세요)의 끝 카드와 꼴을 달리한다(이해 시험 v4 haiku 9번)
    <div style={{ position: 'absolute', left: 65, right: 160, top: 1270, textAlign: 'center', transform: `rotate(-3deg) scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ display: 'inline-block', background: '#E5715C', border: '5px solid #FFF6EC', borderRadius: 22, padding: '14px 30px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 900, fontSize: 58, color: '#FFFFFF', lineHeight: 1.16, whiteSpace: 'nowrap' }}>{END.l1}</div>
        {END.l2 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: '#2F4BA0', lineHeight: 1.25, marginTop: 6, whiteSpace: 'nowrap' }}>{END.l2}</div> : null}
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 편의점 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」, 실제 녹음이 없어 음악과 효과음만 둔다 */}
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
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Cuts />
    <Head />
    {BANDS.map((b, i) => <Band key={i} b={b} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
