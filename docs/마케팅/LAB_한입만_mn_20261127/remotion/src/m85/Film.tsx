// LAB 몽골 M85 「한 입만」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 머리 글 · 게이지 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// M82 「드세요」 Film.tsx에서 가져와 게이지(틀 ③ 상황 쌓임 + 게이지)를 더했다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
// 12-05 판본 틀로 옮김: Film은 판본 글 꾸러미 p(판본.ts LocPack)를 받아 글 자리와 글꼴만 바꾼다. 그림 · 소리 · 박자 · 카메라는 그대로다.
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, END, FILM, FPS, fr, GAUGES, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO, 게이지 } from './data';
import { LocPack } from './판본';
import { 말풍선 } from './말풍선';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], [1, 1.12], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 9 * (1 - (t - sk) / 0.4) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {받은샷.has(`vid/${c.vid}`) ? (
        <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: c.flip ? 'scaleX(-1)' : undefined }} />
      ) : (
        <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: c.flip ? 'scaleX(-1)' : undefined }} />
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

// 머리 글 — 첫 줄 한국어 크게, 둘째 줄 몽골어 물음(교훈 L02 — 「네 마디」 머리 글 꼴을 쓰지 않는다)
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 250, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 92, color: INK, lineHeight: 1.12 }}>{HEAD.l1}</div>
        {pk.head.split('\n').map((l, i) => (
          <div key={i} style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, color: INK, lineHeight: Math.max(1.18, pk.lineH) }}>{l}</div>
        ))}
      </div>
    </div>
  );
};

// 게이지 — 누구의 무엇인지 이름 + 막대 + %(틀 ③). 값이 내려갈 때 0.45초에 걸쳐 줄고 숫자가 한 번 튄다.
// 이름은 판본 글 gauges[i](글자 크기 gaugeSizes[i] · 글꼴 font). 숫자(%)는 판본마다 같다
const Gauge: React.FC<{ g: 게이지; 이름: string; size: number; font: string }> = ({ g, 이름, size, font }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (t < g.at || t >= g.to) return null;
  let v = g.값[0][1];
  let bump = 0;
  for (let i = 1; i < g.값.length; i++) {
    const [s, val] = g.값[i];
    const prev = g.값[i - 1][1];
    if (t >= s) {
      v = interpolate(t, [s, s + 0.45], [prev, val], { ...clamp, easing: Easing.out(Easing.quad) });
      bump = Math.max(bump, interpolate(t, [s, s + 0.12, s + 0.4], [0, 1, 0], clamp));
    }
  }
  const p = pop(frame, g.at);
  const col = v > 55 ? '#3BA55C' : v > 15 ? '#E8A317' : '#D92D20';
  return (
    <div style={{ position: 'absolute', left: 70, top: 1285, width: 560, opacity: Math.min(1, p * 1.5), transform: `scale(${(0.9 + 0.1 * p) * (1 + 0.06 * bump)})`, transformOrigin: 'left center' }}>
      <div style={{ background: PAPER, border: `5px solid ${INK}`, borderRadius: 26, padding: '10px 20px 14px', boxShadow: '0 8px 20px rgba(0,0,0,0.32)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontFamily: font, fontWeight: 800, fontSize: size, color: INK, whiteSpace: 'nowrap' }}>{이름}</span>
          <span style={{ fontFamily: EN, fontWeight: 900, fontSize: 56, color: col, marginLeft: 16 }}>{Math.round(v)}%</span>
        </div>
        <div style={{ marginTop: 8, height: 30, borderRadius: 15, background: '#E9DFCF', border: `4px solid ${INK}`, overflow: 'hidden' }}>
          <div style={{ width: `${v}%`, height: '100%', background: col, borderRadius: 11 }} />
        </div>
      </div>
    </div>
  );
};

// 글은 판본 글 endLine(글꼴 endFont) · endSub(글꼴 font — 비우면 안 그린다)
const End: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  const p2 = pop(frame, END.at + 0.8);
  return (
    <div style={{ position: 'absolute', left: 40, right: 165, top: 250, textAlign: 'center', transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '16px 26px 20px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: pk.endFont, fontWeight: 900, fontSize: pk.endSize, color: INK, lineHeight: Math.max(1.16, pk.lineH), whiteSpace: 'nowrap' }}>{pk.endLine}</div>
        {pk.endSub.trim() ? (
          <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.endSubSize, color: '#2F4BA0', lineHeight: Math.max(1.2, pk.lineH), whiteSpace: 'nowrap', opacity: Math.min(1, p2 * 1.5) }}>{pk.endSub}</div>
        ) : null}
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 방 바탕(합성 잡음)은 뺐다 — 11-27 결정 「바탕 소리는 실제 녹음만」, 실제 녹음이 없어 음악과 효과음만 둔다 */}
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

export const Film: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Cuts />
    <Head pk={p} />
    {GAUGES.map((g, i) => <Gauge key={i} g={g} 이름={p.gauges[i]} size={p.gaugeSizes[i]} font={p.font} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={{ ...s, read: p.reads[i], mean: p.means[i], 읽기크기: p.readSizes[i], 뜻크기: p.meanSizes[i], 글꼴: p.font, lh: p.lineH }} />)}
    <End pk={p} />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
