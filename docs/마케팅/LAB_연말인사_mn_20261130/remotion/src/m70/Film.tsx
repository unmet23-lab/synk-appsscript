// LAB 몽골 M70 「연말에 사장님께 네 마디」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 머리 글 · 위 한 줄 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// M75 「알바 첫날」(11-29 15시 회차) Film.tsx에서 가져왔다(그 편은 M79 「종점이에요」에서).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { BANDS, CAL_END, CAL_HEAD, CLIP, CUTS, Cut, FILM, FPS, fr, SAYS, SCENE_FROM, SCENE_TO, SFX, VO, 달력장 } from './data';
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

// 찢는 달력 한 장 — 머리 글(12/31)과 끝(1/1 06:00)을 같은 달력으로(11-30 이해 시험 v1 GPT 9번 「알바 첫날과 같아 보임」 · 미학 맹검 v1 K8 「기운 납작한 다홍 상자」).
// 종이 · 제본 띠 · 빨간 날짜 머리만 쓴다. 구멍 · 고리는 그리지 않는다(환 공포).
const RED = '#C9483B';
const 달력종이: React.FC<{ d: 달력장 }> = ({ d }) => (
  <div style={{ width: 560, background: PAPER, borderRadius: 16, boxShadow: '0 16px 30px rgba(0,0,0,0.4)', overflow: 'hidden', border: '4px solid #EADBC3' }}>
    <div style={{ height: 24, background: '#5A3A28' }} />
    <div style={{ background: RED, padding: '4px 0 10px', textAlign: 'center', fontFamily: EN, fontWeight: 900, fontSize: 92, color: PAPER, lineHeight: 1.06, letterSpacing: 1 }}>{d.머리}</div>
    <div style={{ padding: '14px 20px 20px', textAlign: 'center' }}>
      {d.줄.map((l, i) => (
        <div key={i} style={{ fontFamily: EN, fontWeight: 900, fontSize: l.크기, color: l.색 === 'red' ? RED : INK, lineHeight: 1.16, whiteSpace: 'nowrap' }}>{l.t}</div>
      ))}
    </div>
  </div>
);
const CAL_LEFT = 492 - 280; // 글 안전 자리(x 65~920)의 가운데

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(CAL_HEAD.at) || frame >= fr(CAL_HEAD.to)) return null;
  const p = pop(frame, CAL_HEAD.at);
  const o = interpolate(frame, [fr(CAL_HEAD.to) - 5, fr(CAL_HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: CAL_LEFT, top: 290, opacity: o * Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * -18}px)` }}>
      <달력종이 d={CAL_HEAD.장} />
    </div>
  );
};

// 끝 — 같은 꼴의 달력이 1/1 06:00으로 뜬다(하룻밤이 지났다). v3에서 12/31 장이 찢겨 나가는 0.35초는 뺐다(GPT 시험관 「날짜가 헷갈림」)
const CalEnd: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(CAL_END.at) || frame >= fr(CAL_END.to)) return null;
  const p = pop(frame, CAL_END.at);
  const o = interpolate(frame, [fr(CAL_END.to) - 5, fr(CAL_END.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: CAL_LEFT, top: 290, opacity: o * Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * -18}px)` }}>
      <달력종이 d={CAL_END.장} />
    </div>
  );
};

// 근무표 손글씨 — 사장님이 든 근무표 위에 1/1 · 06:00(빈 근무표가 뜻 없이 보였다 — 미학 맹검 v1 K13)
const Clip: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(CLIP.at) || frame >= fr(CLIP.to)) return null;
  const p = pop(frame, CLIP.at);
  return (
    <div style={{ position: 'absolute', left: CLIP.x - 170, top: CLIP.y - 110, width: 340, textAlign: 'center', transform: `rotate(${CLIP.rot}deg) scale(${0.8 + 0.2 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 80, color: RED, lineHeight: 1.0 }}>{CLIP.l1}</div>
      <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 80, color: INK, lineHeight: 1.05 }}>{CLIP.l2}</div>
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

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 빵집 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」, 실제 녹음이 없어 음악과 효과음만 둔다 */}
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
    <Clip />
    <CalEnd />
    {BANDS.map((b, i) => <Band key={i} b={b} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
