// LAB 몽골 M100 「하얘졌어」 — M97 「드릴게요」 Film.tsx의 칸 · 소리 층을 가져와 머리 글을 민트 수험표로, 끝을 게이지 · 하얀 까몽으로 바꿨다(교훈 L02 — 지난 편의 남색 띠 · 접수표와 다른 꼴).
// 본보기 ShotLayer처럼 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, GAUGE, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const MINT = '#CFEFE2';
const MINT_D = '#2E7D62';
const CORAL = '#E8503D';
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
  const 박 = (c.beats ?? []).reduce((s, b) => s + interpolate(t, [b - 0.02, b + 0.08, b + 0.3], [0, 1, 0], clamp), 0);
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) }) * (1 + 0.04 * 박);
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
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

// 민트 수험표 — 위쪽 가운데, 위쪽에 짙은 민트 띠(수험표 머리), 가운데 정렬 · 기울이지 않음(이해 시험 v1 둘이 병원 편의 왼쪽 띠 접수표와 같아 보인다고 짚음).
// 0초 훅이라 표정먼저 없이 바로 뜬다
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ borderRadius: 26, border: `5px solid ${INK}`, overflow: 'hidden', boxShadow: '0 12px 24px rgba(0,0,0,0.32)', background: CREAM, textAlign: 'center' }}>
        <div style={{ height: 22, background: MINT_D }} />
        <div style={{ padding: '14px 34px 18px' }}>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>{HEAD.l1}</div>
          {HEAD.l2.map((l, i) => (
            <div key={i} style={{ fontFamily: EN, fontWeight: 700, fontSize: 46, color: MINT_D, lineHeight: 1.2, marginTop: i ? 0 : 8, whiteSpace: 'nowrap' }}>{l}</div>
          ))}
        </div>
      </div>
    </div>
  );
};

// 긴장 게이지 — 위쪽 가운데 알약: 이름 · 세 칸 · n/3. 3/3까지 빨간 칸으로 차고(이해 시험 v1 — 하얀 칸은 빈 칸으로 읽혔다), 색이 돌아오는 칸에서 0으로 내려가며 사라진다
const Gauge: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (t < GAUGE.from || t >= GAUGE.to) return null;
  const n = [...GAUGE.단계].reverse().find(([at]) => t >= at)?.[1] ?? 0;
  const lastAt = [...GAUGE.단계].reverse().find(([at]) => t >= at)?.[0] ?? GAUGE.from;
  const bump = interpolate(frame, [fr(lastAt), fr(lastAt) + 4, fr(lastAt) + 10], [1, 1.12, 1], clamp);
  const p = pop(frame, GAUGE.from);
  const o = interpolate(frame, [fr(GAUGE.to) - 12, fr(GAUGE.to)], [1, 0], clamp);
  const fill = CORAL;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: GAUGE.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, background: MINT, border: `5px solid ${INK}`, borderRadius: 999, padding: '10px 28px', boxShadow: '0 10px 20px rgba(0,0,0,0.3)', transform: `scale(${bump})` }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: INK }}>{GAUGE.이름}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          {[1, 2, 3].map((k) => (
            <div key={k} style={{ width: 62, height: 38, borderRadius: 10, border: `4px solid ${INK}`, background: k <= n ? fill : CREAM }} />
          ))}
        </div>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: INK, minWidth: 74 }}>{n}/3</span>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean; 음악앞?: number }> = ({ from, to, music, 음악앞 = 0 }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} startFrom={fr(음악앞)} volume={(i) => MASTER * 0.15 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(음악앞) + fr(to - from)} /> : null}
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
    <Gauge />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music 음악앞={음악앞} />
  </AbsoluteFill>
);

// 표지 — 새하얗게 질린 몽글 위에 민트 수험표(한국어 한마디 + 몽골어 약속). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/c7.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', transform: 'translateX(-48px)' }}>
      <div style={{ display: 'flex', alignItems: 'stretch', borderRadius: 24, border: `6px solid ${INK}`, overflow: 'hidden', boxShadow: '0 12px 24px rgba(0,0,0,0.32)' }}>
        <div style={{ width: 30, background: MINT_D }} />
        <div style={{ background: CREAM, padding: '22px 40px 26px', textAlign: 'center' }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 80, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>머릿속이 하얘졌어…</div>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: MINT_D, lineHeight: 1.2, marginTop: 10 }}>Сандарсан үедээ хэлэх 3 үг</div>
        </div>
      </div>
    </div>
  </AbsoluteFill>
);
