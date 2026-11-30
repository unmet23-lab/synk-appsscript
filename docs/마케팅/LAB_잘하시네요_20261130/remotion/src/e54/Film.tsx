// LAB 영어 E54 「한국어 잘하시네요!」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 위 한 줄 · 단계 알약 · 고침 줄 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// E53 「막차첫차」 Film.tsx에서 가져와 시계 · 코골이를 빼고 단계 알약(LEVELS)과 고침 줄(FIX — 맞는 말 초록 ✓ · 틀린 말 빨강 ✗ 줄 그음)을 더했다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { AMB, CUTS, Cut, END, FILM, FIX, FPS, fr, LEVELS, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPS, VO } from './data';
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
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: INK, lineHeight: 1.16 }}>{섞어쓰기(w.l1, 70)}</div>
        {w.l2 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 66, color: INK, lineHeight: 1.16 }}>{w.l2}</div> : null}
      </div>
    </div>
  );
};

// 단계 알약 — 「MY KOREAN LEVEL」 이름 · 3칸 셈 · 단계 낱말(교훈 L11)
const Level: React.FC<{ w: (typeof LEVELS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const fill = interpolate(frame, [fr(w.at) + 4, fr(w.at) + 14], [Math.max(0, w.n - 1), w.n], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: w.y, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
      <div style={{ background: INK, borderRadius: 34, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)', textAlign: 'center' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: '#E9DCC8', letterSpacing: 2 }}>MY KOREAN LEVEL</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 6 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ width: 54, height: 30, borderRadius: 10, border: `4px solid ${PAPER}`, background: fill > i + 0.5 ? '#F4C542' : 'transparent' }} />
            ))}
          </div>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 64, color: PAPER }}>{w.t}</div>
        </div>
      </div>
    </div>
  );
};

// 고침 줄 — 친구을 ✗(빨강 · 줄 그음) → 친구를 ✓(초록)(제작 절차 「맞는 말과 틀린 말」)
const Fix: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(FIX.at) || frame >= fr(FIX.to)) return null;
  const p1 = pop(frame, FIX.at);
  const p2 = pop(frame, FIX.okAt);
  const 글 = { fontFamily: KO, fontWeight: 900, fontSize: 96, color: INK, lineHeight: 1.1 } as const;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: FIX.y, display: 'flex', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 26, background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '16px 36px 20px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ ...글, opacity: Math.min(1, p1 * 1.5) }}>
          {FIX.ng[0]}
          <span style={{ color: NG, textDecoration: 'line-through', textDecorationThickness: 8, textDecorationColor: NG }}>{FIX.ng[1]}</span>
          <span style={{ color: NG, fontSize: 72, marginLeft: 10 }}>✗</span>
        </div>
        {/* 12-01 미학 맹검(GPT) 「맞는 말이 뜨기 전 빈자리가 미완성 자막처럼 걸린다」 — 맞는 말이 뜰 때 카드가 넓어진다 */}
        {frame >= fr(FIX.okAt) ? (
          <>
            <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: INK, opacity: Math.min(1, p2 * 1.5) }}>→</div>
            <div style={{ ...글, opacity: Math.min(1, p2 * 1.5), transform: `scale(${0.85 + 0.15 * p2})` }}>
              {FIX.ok[0]}
              <span style={{ color: OK }}>{FIX.ok[1]}</span>
              <span style={{ color: OK, fontSize: 72, marginLeft: 10 }}>✓</span>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top: 250, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '12px 38px 14px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 36, color: INK, letterSpacing: 2, opacity: Math.min(1, pop(frame, END.at) * 1.5) }}>{END.head}</div>
        {END.rows.map(([ko, en], i) => {
          const p = pop(frame, END.at + i * 0.8);
          if (frame < fr(END.at + i * 0.8)) return null; // 12-01 미학 맹검(GPT) 「둘째 줄 자리가 빈 틀로 남는다」 — 줄이 뜰 때 카드가 자란다
          return (
            <div key={ko} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 22, opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
              <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 78, color: INK, lineHeight: 1.14 }}>{ko}</span>
              <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: MEAN }}>= {en}</span>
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
    {LEVELS.map((w, i) => <Level key={i} w={w} />)}
    <Fix />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 박수 치며 활짝 웃는 심사관(a3 시작 그림 · 1080×1920) 위에 끝 카드 두 줄을 처음부터 다 띄운다(E53 표지 꼴).
// 굽기: cp ../영상칸/시작/a3.jpg public/still/cover_a3.jpg && npx remotion still src/index.ts e54-cover ../게시/01-youtube-en/cover.png --frame=0 — 굽고 나서 public/still은 지운다(같은 그림이 영상칸/시작에 있다)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Img src={staticFile('still/cover_a3.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 50, right: 50, top: 290, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `7px solid ${INK}`, borderRadius: 40, padding: '18px 44px 22px', boxShadow: '0 12px 30px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 40, color: INK, letterSpacing: 2 }}>{END.head}</div>
        {END.rows.map(([ko, en]) => (
          <div key={ko} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 24 }}>
            <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 82, color: INK, lineHeight: 1.14 }}>{ko}</span>
            <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: MEAN }}>= {en}</span>
          </div>
        ))}
      </div>
    </div>
  </AbsoluteFill>
);
