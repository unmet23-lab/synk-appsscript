// LAB 몽골 M71 「맛있을때」 — M104 「편찮으세요」 Film.tsx의 칸 · 정지 그림 판 · 소리 층을 가져와 머리 글을 버터색 펠트 메뉴판으로 바꾸고(교훈 L02 — 지난 편의
// 하얀 영수증 · 크림 레시피 카드와 다른 꼴), 후추 이름표 · 끝 줄 카드는 뺐다. 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초 · 안전선 65 · 920).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const 정지 = (c: Cut) => !받은샷.has(`vid/${c.vid}`);
const Shot: React.FC<{ c: Cut }> = ({ c }) => {
  const t = useCurrentFrame() / FPS;
  const 그림 = c.end2 && c.swap2 != null && t >= c.swap2 ? c.end2 : c.end && c.swap != null && t >= c.swap ? c.end : c.still ?? c.vid.replace('.mp4', '');
  return 받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${그림}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );
};

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  let z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  let dx = 0;
  let dy = 0;
  if (정지(c)) {
    // 튐 — 0.25초 동안 1 → 1.05 → 1
    for (const p of [...(c.punch ?? []), ...(c.end && c.swap != null ? [c.swap] : []), ...(c.end2 && c.swap2 != null ? [c.swap2] : [])]) {
      const u = (t - p) / 0.25;
      if (u >= 0 && u <= 1) z *= 1 + 0.05 * Math.sin(Math.PI * u);
    }
    // 흔들기 — 재채기 순간부터 0.35초, 줄어드는 좌우 · 위아래(당김 1.06배 넘게라 가장자리가 안 보인다 — 칸 절반 × (배율 − 1) > 이동폭)
    if (c.shake && c.swap != null) {
      const u = t - c.swap;
      if (u >= 0 && u <= 0.35) {
        const k = 1 - u / 0.35;
        dx = 18 * k * Math.sin(u * 70);
        dy = 10 * k * Math.cos(u * 55);
        z = Math.max(z, 1.06);
      }
    }
  }
  return (
    <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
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

// 갈색 크라프트 선물 꼬리표 — 빨간 실에 매달려 왼쪽 위에서 살짝 흔들린다(지난 5편의 메뉴판 · 레시피 카드 · 영수증과 다른 꼴 · 교훈 L02)
const KRAFT = '#D9B182';
const KRAFT_BORDER = '#7A4C24';
const RED_STRING = '#C42828';
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  const sway = Math.sin((frame / FPS) * 3.2) * 1.8;
  return (
    <div style={{ position: 'absolute', left: 68, top: HEAD.top, opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px) rotate(${sway}deg)`, transformOrigin: '36px -18px' }}>
      <svg width={80} height={54} style={{ position: 'absolute', left: 10, top: -38, overflow: 'visible' }}>
        <path d="M 26 42 Q 18 10 34 -40" fill="none" stroke={RED_STRING} strokeWidth={6} strokeLinecap="round" />
      </svg>
      <div style={{ position: 'relative', background: KRAFT, border: `5px solid ${KRAFT_BORDER}`, borderRadius: 22, padding: '16px 32px 18px 66px', boxShadow: '0 14px 24px rgba(0,0,0,0.34)', maxWidth: 830 }}>
        <div style={{ position: 'absolute', left: 20, top: '50%', transform: 'translateY(-50%)', width: 26, height: 26, borderRadius: '50%', background: '#4B2A14', border: `4px solid ${RED_STRING}` }} />
        {HEAD.lines.map((line, i) => (
          <div key={i} style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: '#24140A', lineHeight: 1.18, whiteSpace: 'nowrap' }}>{line}</div>
        ))}
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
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
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 장갑을 모자처럼 얹고 땀을 흘리는 몽글(s8) 위에 크라프트 선물 꼬리표(한국어 한마디 + 몽골어 호기심 물음). 인스타 3:4 격자 y 240~1680 안
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s8.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 68, top: 285, width: 840, display: 'flex', justifyContent: 'center' }}>
      <div style={{ position: 'relative', background: KRAFT, border: `5px solid ${KRAFT_BORDER}`, borderRadius: 24, padding: '18px 30px 22px 62px', boxShadow: '0 16px 26px rgba(0,0,0,0.36)', textAlign: 'center', maxWidth: 830 }}>
        <div style={{ position: 'absolute', left: 20, top: '50%', transform: 'translateY(-50%)', width: 24, height: 24, borderRadius: '50%', background: '#4B2A14', border: `4px solid ${RED_STRING}` }} />
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 68, color: '#24140A', lineHeight: 1.12, whiteSpace: 'nowrap' }}>안 그래도 갖고 싶었어!</div>
        <div style={{ height: 4, background: KRAFT_BORDER, opacity: 0.45, margin: '10px 20px 10px', borderRadius: 2 }} />
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 38, color: '#3A2010', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Таалагдаагүй бэлэг авбал юу гэх вэ?</div>
      </div>
    </div>
  </AbsoluteFill>
);
