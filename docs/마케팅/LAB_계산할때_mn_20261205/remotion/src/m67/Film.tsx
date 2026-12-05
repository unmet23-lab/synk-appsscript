// LAB 몽골 M67 「계산할때」 — M100 「하얘졌어」 Film.tsx의 칸 · 소리 층을 가져와 머리 글을 하얀 영수증 띠로 바꾸고, 게이지 대신 회상 칸(바랜 빛 · 번져 들어옴)과
// 때를 알리는 위 한 줄을 더했다(교훈 L02 — 지난 편의 민트 수험표 · 쪽빛 접수표 · 남색 띠와 다른 꼴, 교훈 L07 — 회상은 0.3초 먼저 이름표 · 번짐).
// 본보기 ShotLayer처럼 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFFFFF';
const RECEIPT_GREY = '#8A8A8A';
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
  // 회상 칸은 앞 칸 위로 0.35초에 걸쳐 번져 들어온다(딱 자르지 않는다 — 교훈 L07)
  const o = c.회상 ? interpolate(t, [0, 0.35], [0, 1], clamp) : 1;
  return (
    <AbsoluteFill style={{ opacity: o, filter: c.회상 ? 'sepia(0.6) saturate(0.75) brightness(1.04)' : undefined }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
        <Shot c={c} />
      </AbsoluteFill>
      {c.회상 ? <AbsoluteFill style={{ boxShadow: 'inset 0 0 160px 40px rgba(60,35,10,0.45)' }} /> : null}
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len + (c.꼬리 ?? 0) > from).map((c, i) => (
      <Sequence key={i} from={fr(c.at - from)} durationInFrames={fr(c.len + (c.꼬리 ?? 0))} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 하얀 영수증 띠 — 위쪽 가운데, 흰 감열지에 아래 끝이 톱니로 찢긴 꼴. 첫 줄과 네 마디 줄 사이에 점선. 0초 훅이라 표정먼저 없이 바로 뜬다
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  const 톱니 = Array.from({ length: 25 }, (_, i) => `${100 - (i * 100) / 24}% ${i % 2 ? 100 : 96}%`).join(', ');
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) translateY(${(1 - p) * -40}px)` }}>
      <div style={{ filter: 'drop-shadow(0 12px 14px rgba(0,0,0,0.35))' }}>
        <div style={{ background: PAPER, padding: '20px 36px 34px', textAlign: 'center', clipPath: `polygon(0 0, 100% 0, ${톱니}, 0 96%)` }}>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>{HEAD.l1}</div>
          <div style={{ borderTop: `4px dashed ${RECEIPT_GREY}`, margin: '12px 0 10px' }} />
          {HEAD.l2.map((l, i) => (
            <div key={i} style={{ fontFamily: EN, fontWeight: 700, fontSize: 36, color: '#3B3B3B', lineHeight: 1.22, whiteSpace: 'nowrap' }}>{l}</div>
          ))}
        </div>
      </div>
    </div>
  );
};

// 되감기 표시(이모지 대신 그린 세모 둘 — 교훈 P34)
const 되감기: React.FC = () => (
  <svg width={52} height={34} viewBox="0 0 52 34" style={{ marginRight: 14 }}>
    <polygon points="24,0 24,34 0,17" fill={PAPER} />
    <polygon points="50,0 50,34 26,17" fill={PAPER} />
  </svg>
);

// 위 한 줄 — 짙은 알약에 흰 글. 회상 줄은 되감기 표시를 앞에 단다
const TopLine: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const l = TOPLINES.find((x) => t >= x.at && t < x.to);
  if (!l) return null;
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(43,27,18,0.88)', borderRadius: 999, padding: '14px 40px', boxShadow: '0 10px 20px rgba(0,0,0,0.3)' }}>
        {l.회상 ? <되감기 /> : null}
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 56, color: PAPER, whiteSpace: 'nowrap' }}>{l.t}</span>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean; 음악앞?: number }> = ({ from, to, music, 음악앞 = 0 }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} startFrom={fr(음악앞)} volume={(i) => MASTER * 0.22 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(음악앞) + fr(to - from)} /> : null}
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

// 음악앞 = 앞에 붙은 인사 카드가 이미 튼 배경음 초(Greeting.tsx) — 본편은 곡의 그 자리부터 이어 튼다
export const Film: React.FC<{ 음악앞?: number }> = ({ 음악앞 = 0 }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head />
    <TopLine />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music 음악앞={음악앞} />
  </AbsoluteFill>
);

// 표지 — 카드 밀고 당기기 장면 위에 영수증 띠(한국어 한마디 + 몽골어 약속). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s4.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', transform: 'translateX(-48px)' }}>
      <div style={{ filter: 'drop-shadow(0 12px 14px rgba(0,0,0,0.35))' }}>
        <div style={{ background: PAPER, padding: '22px 40px 38px', textAlign: 'center', clipPath: `polygon(0 0, 100% 0, ${Array.from({ length: 25 }, (_, i) => `${100 - (i * 100) / 24}% ${i % 2 ? 100 : 96}%`).join(', ')}, 0 96%)` }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 84, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>내가 낼게!</div>
          <div style={{ borderTop: `4px dashed ${RECEIPT_GREY}`, margin: '12px 0 10px' }} />
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: INK, lineHeight: 1.2 }}>Тооцоо хийхдээ хэлэх 4 хэллэг</div>
        </div>
      </div>
    </div>
  </AbsoluteFill>
);
