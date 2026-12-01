// LAB 몽골 M94 「사진 좀 찍어 주세요!」 — M62 「집에 가고 싶어」 Film.tsx에서 가져와 생각 풍선 · 표 꼬리표 · 장소 띠를 빼고,
// 머리 글과 끝 줄을 카메라 뷰파인더 틀로, 연사 칸에 얇은 셔터 빛을 더했다.
// 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고 칸마다 12% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { EN } from '../lib/fonts';
import { CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const BG = '#1d1712';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

// 흔들기 폭(px). 흔드는 칸은 처음부터 조금 키워 가장자리가 드러나지 않게 한다(현장 노트 VID-ED-04 — 늘어난 폭 > 이동 폭)
const SHAKE = 9;
const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const ox = c.ox ?? 50;
  const 여유 = c.shake != null ? 1 + (SHAKE + 2) / ((1080 * Math.min(ox, 100 - ox)) / 100) : 1;
  const z = Math.max(c.zoom ?? 1, 여유) * interpolate(t, [0, c.len], [1, 1.06], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * SHAKE * (1 - (t - sk) / 0.4) : 0;
  const 그림 = { width: '100%', height: '100%', objectFit: 'cover' } as const;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${ox}% ${c.oy ?? 50}%` }}>
      {받은샷.has(`vid/${c.vid}`) ? (
        <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted trimBefore={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={그림} />
      ) : (
        <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={그림} />
      )}
    </AbsoluteFill>
  );
};

// 칸 시작 · 끝을 프레임으로 맞춰 잇는다 — 소수 초(2.15초 같은)를 따로 반올림하면 칸 사이에 한 프레임 틈이나 겹침이 생긴다
const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.map((c) => ({ c, s: fr(c.at), e: fr(c.at + c.len) }))
      .filter(({ s, e }) => s < fr(to) && e > fr(from))
      .map(({ c, s, e }, i) => (
        <Sequence key={i} from={s - fr(from)} durationInFrames={e - s} layout="none">
          <CutLayer c={c} />
        </Sequence>
      ))}
  </>
);

// 셔터 빛 — 찰칵 소리(shutter.wav)마다 0.12초(4프레임) 얇은 흰빛. 가장 밝을 때 0.32라 눈부시지 않다
const 찰칵 = SFX.filter(([, f]) => f === 'shutter.wav').map(([t]) => fr(t));
const ShutterFlash: React.FC = () => {
  const frame = useCurrentFrame();
  const o = Math.max(0, ...찰칵.map((s) => (frame >= s && frame < s + 4 ? 0.32 * (1 - (frame - s) / 4) : 0)));
  if (o <= 0) return null;
  return <AbsoluteFill style={{ backgroundColor: '#fff', opacity: o }} />;
};

// 카메라 뷰파인더 틀 — 담백한 어두운 유리 판과 네 모서리 얇은 L자 꺾쇠(GPT 교차 검수 반영: 빨간 녹화점 제거 · 슬림 패딩으로 까몽 귀 가림 0).
// 지난 다섯 편의 노란 쪽지 · 흰 상자와 다른 꼴(교훈 L02). 판은 안전선(가로 65~920) 안의 left 72 · 폭 836 · top 270에 둔다.
const CREAM = '#FFF8EC';
const CORAL = '#FF6B57';
const GLASS = 'rgba(27, 21, 18, 0.78)';
const DARK = '#1B1512';
const CARD = { left: 72, width: 836, top: 270 };
const PAD_X = 56;
const 안폭 = CARD.width - PAD_X * 2;
// 기준 크기에서 안 폭을 넘으면 줄인 글자 크기(덧붙는 폭은 글자 크기에 비례하는 em 값)
const 맞춤 = (t: string, weight: string, base: number, 덧em = 0) => {
  const w1 = measureText({ text: t, fontFamily: 'Inter Tight', fontWeight: weight, fontSize: 100 }).width / 100;
  return Math.min(base, 안폭 / (w1 + 덧em));
};

const 꺾쇠길이 = 42;
const 꺾쇠굵기 = 5;
const Brackets: React.FC<{ inset: number }> = ({ inset }) => {
  const b = `${꺾쇠굵기}px solid rgba(255, 248, 236, 0.85)`;
  const base: React.CSSProperties = { position: 'absolute', width: 꺾쇠길이, height: 꺾쇠길이 };
  return (
    <>
      <div style={{ ...base, left: inset, top: inset, borderLeft: b, borderTop: b, borderTopLeftRadius: 12 }} />
      <div style={{ ...base, right: inset, top: inset, borderRight: b, borderTop: b, borderTopRightRadius: 12 }} />
      <div style={{ ...base, left: inset, bottom: inset, borderLeft: b, borderBottom: b, borderBottomLeftRadius: 12 }} />
      <div style={{ ...base, right: inset, bottom: inset, borderRight: b, borderBottom: b, borderBottomRightRadius: 12 }} />
    </>
  );
};

// lock 0 → 1: 꺾쇠가 판 가장자리에서 12px 안으로 모여 초점이 잡힌다(작은 움직임 한 번)
const Viewfinder: React.FC<{ lock: number; children: React.ReactNode }> = ({ lock, children }) => (
  <div style={{ position: 'relative', background: GLASS, borderRadius: 24, padding: `28px ${PAD_X}px 24px`, boxShadow: '0 14px 30px rgba(0,0,0,0.32)', textAlign: 'center' }}>
    <Brackets inset={4 + 12 * lock} />
    {children}
  </div>
);

// 머리 글 — 큰 줄 「Зураг даруулах 3 хэллэг」(숫자 3은 산호 배지), 작은 줄 세 항목. 0초 첫 프레임부터 선명히 보인다(Fable 교차 검수 반영).
const ViewfinderHead: React.FC<{ still?: boolean }> = ({ still = false }) => {
  const frame = useCurrentFrame();
  if (!still && (frame < fr(HEAD.at) || frame >= fr(HEAD.to))) return null;
  const 즉시 = still || HEAD.at === 0;
  const p = 즉시 ? 1 : pop(frame, HEAD.at);
  const lock = still ? 1 : interpolate(frame, [fr(HEAD.at), fr(HEAD.at) + 8], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = still ? 1 : Math.min(1, p * 1.5) * interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  // 글자 크기는 그릴 때 잰다 — 모듈을 읽을 때 재면 글꼴이 아직 안 들어와 대체 글꼴 폭이 measureText 캐시에 남는다
  const 머리큰 = 맞춤(`${HEAD.l1a}${HEAD.num}${HEAD.l1b}`, '800', 74, 0.52);
  const 머리작은 = 맞춤(HEAD.l2, '700', 44);
  return (
    <div style={{ position: 'absolute', left: CARD.left, width: CARD.width, top: CARD.top, opacity: o, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: '50% 0%' }}>
      <Viewfinder lock={lock}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 머리큰, color: CREAM, lineHeight: 1.15, whiteSpace: 'pre' }}>
          {HEAD.l1a}
          <span style={{ display: 'inline-block', background: CORAL, color: DARK, borderRadius: 14, padding: '0 0.2em', margin: '0 0.03em', lineHeight: 1.1 }}>{HEAD.num}</span>
          {HEAD.l1b}
        </div>
        <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 머리작은, color: 'rgba(255, 248, 236, 0.86)', lineHeight: 1.25, marginTop: 10, whiteSpace: 'pre' }}>{HEAD.l2}</div>
      </Viewfinder>
    </div>
  );
};

// 끝 줄 — 같은 뷰파인더 틀(머리 글과 수미상관), 둘째 줄은 0.9초 시차로 펀치라인처럼 등장한다(교훈 P12 · 화면 글 0.83초 간격 · GPT 교차 검수 반영).
const ViewfinderEnd: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  const p2 = pop(frame, END.at + 0.9);
  const lock = interpolate(frame, [fr(END.at), fr(END.at) + 8], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const 끝크기 = Math.min(맞춤(END.l1, '800', 60), 맞춤(END.l2, '800', 60));
  return (
    <div style={{ position: 'absolute', left: CARD.left, width: CARD.width, top: CARD.top, opacity: Math.min(1, p * 1.5), transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: '50% 0%' }}>
      <Viewfinder lock={lock}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 끝크기, color: CREAM, lineHeight: 1.16, whiteSpace: 'pre' }}>{END.l1}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 끝크기, color: CORAL, lineHeight: 1.16, whiteSpace: 'pre', opacity: Math.min(1, p2 * 1.5), transform: `translateY(${(1 - p2) * 8}px)` }}>{END.l2}</div>
      </Viewfinder>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => {
  const n = fr(to - from);
  return (
    <>
      {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [n - 15, n], [1, 0], clamp)} trimAfter={n} /> : null}
      {/* 방 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」 */}
      {VO.filter((v) => v.at >= from - 0.01 && v.at < to).map((v) => (
        <Sequence key={v.id} from={fr(v.at - from)} layout="none">
          <Audio
            src={staticFile(`vo/${v.id}.wav`)}
            trimAfter={v.endAt}
            volume={(i) => MASTER * (v.vol ?? 1) * (v.endAt != null ? interpolate(i, [v.endAt - 4, v.endAt], [1, 0], clamp) : 1)}
          />
        </Sequence>
      ))}
      {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v]) => (
        <Sequence key={`${t}-${f}`} from={fr(t - from)} layout="none">
          <Audio src={staticFile(`sfx/${f}`)} volume={v * MASTER} />
        </Sequence>
      ))}
    </>
  );
};

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BG }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

// 표지 — 포토밤 사진(s9 시작 그림) 위에 뷰파인더 머리 글만, 다 나타난 상태로 한 장
export const CoverFrame: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BG }}>
    <Img src={staticFile('still/s9.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <ViewfinderHead still />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BG }}>
    <Cuts />
    <ShutterFlash />
    <ViewfinderHead />
    {SAYS.map((s, i) => (
      <말풍선 key={i} w={s} />
    ))}
    <ViewfinderEnd />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
