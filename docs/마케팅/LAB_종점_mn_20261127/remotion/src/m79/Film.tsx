// LAB 몽골 M79 「종점이에요」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 머리 글 · 위 한 줄 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// M85 「한 입만」(11-27 07시 회차) Film.tsx에서 가져와 게이지를 빼고 위 한 줄(BANDS)을 더했다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
// 12-04 판본 틀로 옮김: Film은 판본 글 꾸러미 p(판본.ts LocPack)를 받아 글 자리와 글꼴만 바꾼다. 그림 · 소리 · 박자 · 카메라는 그대로다.
import { BandAt, BANDS, CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { LocPack } from './판본';
import { 말풍선 } from './말풍선';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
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

// 머리 글 — 원본처럼 물음(«…өнгөрчихвөл?»)으로 열고, 셋째 줄에 얻는 것을 숫자로 약속한다(장부 머리말 「몽골 편 고르기」 2 · 교훈 L02 — 「… үед хэлэх 4 хэллэг」 꼴을 쓰지 않는다)
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const p3 = pop(frame, HEAD.at); // 11-29: 셋째 줄도 함께 띄운다 — 0.45초 늦게 뜨면 1.4초만 보여 읽기에 모자람(화면글검사)
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 270, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        {pk.head.split('\n').map((l, i) => (
          <div key={i} style={{ fontFamily: pk.font, fontWeight: 900, fontSize: pk.headSize, color: INK, lineHeight: Math.max(1.14, pk.lineH) }}>{l}</div>
        ))}
        {pk.headSub.trim() ? (
          <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSubSize, color: '#2F4BA0', lineHeight: Math.max(1.25, pk.lineH), marginTop: 6, opacity: Math.min(1, p3 * 1.5) }}>{pk.headSub}</div>
        ) : null}
      </div>
    </div>
  );
};

// 위 한 줄 — 짙은 띠(어디 · 무슨 일인지 칸 사이를 잇는다)
const Band: React.FC<{ b: BandAt; t: string; size: number; pk: LocPack }> = ({ b, t, size, pk }) => {
  const frame = useCurrentFrame();
  if (!t.trim() || frame < fr(b.at) || frame >= fr(b.to)) return null;
  const p = pop(frame, b.at);
  return (
    <div style={{ position: 'absolute', left: b.safe ? 65 : 0, right: b.safe ? 160 : 0, top: b.top ?? 285, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * -12}px)` }}>
      <div style={{ display: 'inline-block', background: 'rgba(28,24,40,0.86)', border: '4px solid #FFF8EC', borderRadius: 22, padding: '10px 30px 14px', fontFamily: pk.font, fontWeight: 800, fontSize: size, color: '#FFF8EC', lineHeight: Math.max(1.2, pk.lineH), whiteSpace: 'nowrap' }}>{t}</div>
    </div>
  );
};

const End: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  return (
    <div style={{ position: 'absolute', left: 50, right: 165, top: 330, textAlign: 'center', transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '16px 30px 20px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: pk.font, fontWeight: 900, fontSize: pk.endSize, color: INK, lineHeight: Math.max(1.16, pk.lineH), whiteSpace: 'nowrap' }}>{pk.endLine}</div>
        {pk.endSub.trim() ? <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.endSubSize, color: '#2F4BA0', lineHeight: Math.max(1.25, pk.lineH), marginTop: 6, whiteSpace: 'nowrap' }}>{pk.endSub}</div> : null}
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 버스 · 풀밭 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」, 실제 녹음이 없어 음악과 효과음만 둔다 */}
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
    {BANDS.map((b, i) => <Band key={i} b={b} t={p.bands[i]} size={p.bandSizes[i]} pk={p} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={{ ...s, read: p.reads[i], mean: p.means[i], 읽기크기: p.readSizes[i], 뜻크기: p.meanSizes[i], 글꼴: p.font, lh: p.lineH }} />)}
    <End pk={p} />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
