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

// 버터색 펠트 메뉴판 — 위쪽 가운데, 갈색 바늘땀 점선 테두리 · 둥근 모서리. 첫 줄과 네 마디 줄 사이에 갈색 줄. 0초 훅이라 표정먼저 없이 바로 뜬다
const BUTTER = '#FFE9A8';
const STITCH = '#8A5A2B';
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-50px) translateY(${(1 - p) * -40}px)` }}>
      <div style={{ background: BUTTER, borderRadius: 28, padding: 10, boxShadow: '0 14px 22px rgba(0,0,0,0.3)' }}>
        <div style={{ border: `5px dashed ${STITCH}`, borderRadius: 20, padding: '14px 26px 16px', textAlign: 'center' }}>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: INK, lineHeight: 1.15, whiteSpace: 'nowrap' }}>{HEAD.l1}</div>
          <div style={{ height: 4, background: STITCH, opacity: 0.55, margin: '10px 20px 8px', borderRadius: 2 }} />
          {HEAD.l2.map((l, i) => (
            <div key={i} style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: '#3A2814', lineHeight: 1.24, whiteSpace: 'nowrap' }}>{l}</div>
          ))}
        </div>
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

// 표지 — 펄쩍 뛰는 사장님과 휘둥그레진 몽글(③ 칸) 위에 메뉴판(한국어 한마디 + 몽골어 약속). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s4.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 320, display: 'flex', justifyContent: 'center', transform: 'translateX(-50px)' }}>
      <div style={{ background: BUTTER, borderRadius: 28, padding: 10, boxShadow: '0 14px 22px rgba(0,0,0,0.3)' }}>
        <div style={{ border: `5px dashed ${STITCH}`, borderRadius: 20, padding: '16px 34px 20px', textAlign: 'center' }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 92, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>밥도둑이네요!</div>
          <div style={{ height: 4, background: STITCH, opacity: 0.55, margin: '10px 20px 8px', borderRadius: 2 }} />
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 46, color: INK, lineHeight: 1.2, whiteSpace: 'nowrap' }}>Хоол амттай үед хэлэх 4 хэллэг</div>
        </div>
      </div>
    </div>
  </AbsoluteFill>
);
