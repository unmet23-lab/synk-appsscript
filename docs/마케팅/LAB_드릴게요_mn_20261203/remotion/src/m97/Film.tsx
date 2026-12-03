// LAB 몽골 M97 「드릴게요」 — M66 「병원에서 네 마디」 Film.tsx의 칸 · 소리 층을 가져와 머리 글 · 끝 줄을 남색 띠로 바꿨다(교훈 L02 — 지난 편의 접수표와 다른 꼴).
// 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, END, FILM, FPS, fr, HEAD, NOTE, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const NAVY = '#24346E';
const CREAM = '#FFF8EC';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 9 * (1 - (t - sk) / 0.4) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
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

// 남색 띠 — 위쪽 가운데, 크림 글자. 여는 칸(무엇을 묻나)과 끝 칸(친구에게 / 교수님께)이 짝이다
const Band: React.FC<{ p: number; o?: number; top: number; children: React.ReactNode }> = ({ p, o = 1, top, children }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -50}px)` }}>
    <div style={{ background: NAVY, borderRadius: 30, border: `5px solid ${INK}`, padding: '20px 44px 24px', boxShadow: '0 12px 24px rgba(0,0,0,0.32)', textAlign: 'center' }}>{children}</div>
  </div>
);

// 선물 꼬리표 — 상자 바로 아래 크림 종이 꼬리표(왼쪽 끝이 뾰족한 꼴, 구멍 없음). 첫 칸에만
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: HEAD.top, display: 'flex', justifyContent: 'center', transform: `translateX(${HEAD.x - 540}px) rotate(-2deg) scale(${0.9 + 0.1 * p})`, opacity: Math.min(1, p * 1.5) * o }}>
      <div style={{ position: 'relative', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.35))' }}>
        <div style={{ background: '#C8963E', clipPath: 'polygon(34px 0, 100% 0, 100% 100%, 34px 100%, 0 50%)', padding: 5 }}>
          <div style={{ background: '#FFF3D6', clipPath: 'polygon(31px 0, 100% 0, 100% 100%, 31px 100%, 0 50%)', padding: '14px 30px 16px 52px', textAlign: 'center' }}>
            <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: INK, lineHeight: 1.14, whiteSpace: 'pre' }}>{HEAD.l1}</div>
            <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: NAVY, lineHeight: 1.14, whiteSpace: 'pre' }}>{HEAD.l2}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

// 주다 → 드리다 쪽지 — 부푸는 까몽 위(위쪽 안전선 안)
const Note: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(NOTE.at) || frame >= fr(NOTE.to)) return null;
  return (
    <Band p={pop(frame, NOTE.at)} top={285}>
      <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 70, color: CREAM, lineHeight: 1.15, whiteSpace: 'pre' }}>
        {NOTE.ko.map((k, i) => (
          <span key={i} style={{ color: k.c === 'ok' ? '#5BE0A8' : CREAM, fontFamily: '화살' in k ? EN : KO, fontWeight: '화살' in k ? 800 : 900 }}>{k.t}</span>
        ))}
      </div>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 60, color: '#FFD45C', lineHeight: 1.2, whiteSpace: 'pre' }}>{NOTE.mn}</div>
    </Band>
  );
};

// 끝 칠판 — 초록 칠판 쪽지에 나무 테, 분필 흰 글(왼쪽 위). 세 단계를 0.8초 간격으로
const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  return (
    <div style={{ position: 'absolute', left: 52, top: 300, opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * -40}px) rotate(-1.5deg)`, transformOrigin: '0% 0%' }}>
      <div style={{ background: '#2F4A3A', border: '10px solid #C8955A', borderRadius: 18, padding: '18px 34px 22px', boxShadow: '0 12px 24px rgba(0,0,0,0.35)' }}>
        {END.줄.map((l, i) => (
          <div key={i} style={{ whiteSpace: 'pre', lineHeight: 1.28, opacity: i ? Math.min(1, pop(frame, END.at + 0.85 * i) * 1.5) : 1 }}>
            <span style={{ fontFamily: EN, fontWeight: 700, fontSize: 50, color: '#E9E4D6' }}>{l.mn} → </span>
            <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 64, color: l.ok ? '#7CE0A8' : '#FFFDF5' }}>{l.ko}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 방 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」 */}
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
    <Note />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 풍선처럼 부푼 까몽 위에 남색 띠(무엇을 묻나). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s4.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <Band p={1} top={300}>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 84, color: CREAM, lineHeight: 1.12, whiteSpace: 'pre' }}>{'Багшдаа'}</div>
      <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 104, lineHeight: 1.15, whiteSpace: 'pre' }}>
        <span style={{ color: '#FF8A7A', textDecoration: 'line-through', textDecorationThickness: 8 }}>줄게</span>
        <span style={{ color: CREAM }}> → </span>
        <span style={{ color: '#5BE0A8' }}>드릴게요</span>
      </div>
    </Band>
  </AbsoluteFill>
);
