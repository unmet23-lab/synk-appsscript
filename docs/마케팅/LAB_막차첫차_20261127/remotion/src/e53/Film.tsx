// LAB 영어 E53 「막차 · 첫차」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 위 한 줄 · 시계 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// M82 「드세요」 · M85 「한 입만」 Film.tsx에서 가져와 위 한 줄 여럿 · 시계 알약 · 바탕 소리 갈아 끼우기를 더했다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { AMB, CLOCKS, CUTS, Cut, END, FILM, FPS, fr, SAYS, SCENE_FROM, SCENE_TO, SFX, SNORE, TOPS, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const MEAN = '#2F4BA0';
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

// 위 한 줄 — 한글이 섞이면 한글만 SUIT로(Inter Tight에는 한글이 없다)
const 섞어쓰기 = (s: string, size: number) =>
  s.split(/([가-힣]+)/).map((p, i) => (/[가-힣]/.test(p) ? <span key={i} style={{ fontFamily: KO, fontWeight: 900, fontSize: size * 1.12 }}>{p}</span> : <span key={i}>{p}</span>));

const Top: React.FC<{ w: (typeof TOPS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const o = interpolate(frame, [fr(w.to) - 5, fr(w.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 260, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 66, color: INK, lineHeight: 1.16 }}>{섞어쓰기(w.l1, 66)}</div>
        {w.l2 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 66, color: INK, lineHeight: 1.16 }}>{w.l2}</div> : null}
      </div>
    </div>
  );
};

const Clock: React.FC<{ w: (typeof CLOCKS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  return (
    <div style={{ position: 'absolute', right: 165, top: 300, transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <span style={{ display: 'inline-block', background: INK, color: PAPER, fontFamily: EN, fontWeight: 800, fontSize: 58, padding: '8px 28px 10px', borderRadius: 999 }}>{w.t}</span>
    </div>
  );
};

const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 250, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '16px 40px 20px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        {END.rows.map(([ko, en], i) => {
          const p = pop(frame, END.at + i * 0.8);
          return (
            <div key={ko} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 24, opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
              <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 96, color: INK, lineHeight: 1.12 }}>{ko}</span>
              <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 58, color: MEAN }}>= {en}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {AMB.filter(([a, b]) => b > from && a < to).map(([a, b, f, v]) => (
      <Sequence key={`${a}-${f}`} from={fr(Math.max(a, from) - from)} durationInFrames={fr(Math.min(b, to) - Math.max(a, from))} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} loop volume={(i) => MASTER * v * interpolate(i, [0, 6, fr(Math.min(b, to) - Math.max(a, from)) - 6, fr(Math.min(b, to) - Math.max(a, from))], [0, 1, 1, 0], clamp)} />
      </Sequence>
    ))}
    {SNORE[0] >= from && SNORE[0] < to ? (
      <Sequence from={fr(SNORE[0] - from)} durationInFrames={fr(SNORE[1] - SNORE[0])} layout="none">
        <Audio src={staticFile('sfx/snore.wav')} volume={MASTER * 0.35} />
      </Sequence>
    ) : null}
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
    {TOPS.map((w, i) => <Top key={i} w={w} />)}
    {CLOCKS.map((w, i) => <Clock key={i} w={w} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
