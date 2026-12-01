// LAB 영어 E55 「방 · 빵 · 팡」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 위 한 줄 · 낱말 꼬리표 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// E54 「잘하시네요」 Film.tsx에서 가져와 단계 알약 · 고침 줄을 빼고 낱말 꼬리표(TAGS — 빵을 사려는 몽글에게 방 · 팡은 빨강 ✗, 빵은 초록 ✓)를 더했다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { AMB, CUTS, Cut, END, FILM, FPS, fr, SAYS, SCENE_FROM, SCENE_TO, SFX, TAGS, TOPS, VO } from './data';
import { NG, OK, 말풍선 } from './말풍선';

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

const Top: React.FC<{ w: (typeof TOPS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const o = interpolate(frame, [fr(w.to) - 5, fr(w.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 260, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: INK, lineHeight: 1.16 }}>{w.l1}</div>
        {w.l2 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 66, color: INK, lineHeight: 1.16 }}>{w.l2}</div> : null}
      </div>
    </div>
  );
};

// 낱말 꼬리표 — 큰 한 글자(빨강 ✗ · 초록 ✓) · 읽기 · = 영어 뜻 · 알약(무엇이 틀리고 맞는지)
const Tag: React.FC<{ w: (typeof TAGS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const o = interpolate(frame, [fr(w.to) - 5, fr(w.to)], [1, 0], clamp);
  const 색 = w.c === 'ok' ? OK : NG;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: w.y, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.85 + 0.15 * p})` }}>
      <div style={{ background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '10px 40px 16px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)', textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 22 }}>
          <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 120, color: 색, lineHeight: 1.08 }}>{w.ko}</span>
          <span style={{ fontFamily: EN, fontWeight: 700, fontSize: 58, color: '#4A3A30' }}>{w.read}</span>
          <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 76, color: MEAN }}>= {w.en}</span>
        </div>
        <div style={{ display: 'inline-block', background: 색, color: '#fff', fontFamily: EN, fontWeight: 800, fontSize: 50, lineHeight: 1.2, padding: '2px 28px 6px', borderRadius: 999, marginTop: 4 }}>{w.note}</div>
      </div>
    </div>
  );
};

const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top: 250, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '12px 44px 16px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 38, color: INK, letterSpacing: 3, opacity: Math.min(1, pop(frame, END.at) * 1.5) }}>{END.head}</div>
        {END.rows.map(([ko, read, en], i) => {
          const p = pop(frame, END.at + i * 0.8);
          if (frame < fr(END.at + i * 0.8)) return null; // 줄이 뜰 때 카드가 자란다(빈 틀을 남기지 않는다)
          return (
            <div key={ko} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 22, opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
              <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 96, color: INK, lineHeight: 1.12 }}>{ko}</span>
              <span style={{ fontFamily: EN, fontWeight: 700, fontSize: 54, color: '#4A3A30', minWidth: 150, textAlign: 'left' }}>{read}</span>
              <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 64, color: MEAN, minWidth: 230, textAlign: 'left' }}>= {en}</span>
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
        <Audio src={staticFile(`sfx/${f}`)} loop volume={MASTER * v} />
      </Sequence>
    ))}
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
    {TAGS.map((w, i) => <Tag key={i} w={w} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 빵이 산처럼 쏟아지는 칸(s8 시작 그림 · 1080×1920) 위에 끝 줄 셋을 처음부터 다 띄운다(E54 표지 꼴).
// 굽기: cp ../영상칸/시작/s8.jpg public/still/cover_s8.jpg && npx remotion still src/index.ts e55-cover ../게시/01-youtube-en/cover.png --frame=0 — 굽고 나서 public/still/cover_s8.jpg는 지운다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Img src={staticFile('still/cover_s8.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 50, right: 50, top: 290, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `7px solid ${INK}`, borderRadius: 40, padding: '18px 48px 22px', boxShadow: '0 12px 30px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: INK, letterSpacing: 3 }}>{END.head}</div>
        {END.rows.map(([ko, read, en]) => (
          <div key={ko} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 22 }}>
            <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 100, color: INK, lineHeight: 1.12 }}>{ko}</span>
            <span style={{ fontFamily: EN, fontWeight: 700, fontSize: 56, color: '#4A3A30', minWidth: 150, textAlign: 'left' }}>{read}</span>
            <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 66, color: MEAN, minWidth: 230, textAlign: 'left' }}>= {en}</span>
          </div>
        ))}
      </div>
    </div>
  </AbsoluteFill>
);
