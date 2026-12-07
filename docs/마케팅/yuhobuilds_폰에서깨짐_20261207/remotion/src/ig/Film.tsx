// yuhobuilds Y108 「AI로 만든 공고 화면, 폰에서 열어 보니 제목이 세로로」 본편.
// 화면 결: 장면 위 그늘 + 큰 흰 글자(SUIT) · 버터 한 곳(장부 머리말 「화면 결」). 공고 페이지는 실제로 띄워 찍은 판(public/sweep)이다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { BGM, LEN, LEN_POST, SFX, SFX_END, T, TG, TITLE_BEFORE, TITLE_AFTER, VO } from './timeline';

export const FPS = 30;
const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const SCENE_LEN = 5.3;

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const MASTER = 1;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const OUT = Easing.bezier(0.22, 1, 0.36, 1);
const IO = Easing.bezier(0.45, 0, 0.55, 1);

type Ending_ = 'dm' | 'post';

/** 지금 초(시퀀스 안이 아니라 본편 기준) */
const TimeCtx = React.createContext(0);
const useT = () => useCurrentFrame() / FPS + React.useContext(TimeCtx);

// ───────────── 공통 부품 ─────────────

/** 몽글 책상 사진을 흐리게 깐 바탕 + 위 그늘 */
const Bg: React.FC<{ dim?: number }> = ({ dim = 0.42 }) => (
  <AbsoluteFill>
    <Img src={staticFile('still/i_phone.jpg')} style={{ width: 1080, height: 1920, objectFit: 'cover', filter: `blur(26px) brightness(${dim})`, transform: 'scale(1.12)' }} />
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.78) 0%, rgba(10,10,10,0.35) 26%, rgba(10,10,10,0) 40%)' }} />
  </AbsoluteFill>
);

/** 큰 글자 한 줄 — 줄 단위 28px 올림 + 불투명도(장부 「화면 결」 ③). at~to 동안 보인다. */
const Head: React.FC<{ t: number; at: number; to?: number; text: string; butter?: boolean; top?: number; size?: number }> = ({ t, at, to = 99, text, butter, top = 286, size = 104 }) => {
  const p = interpolate(t, [at, at + 0.3], [0, 1], { ...clamp, easing: OUT });
  const q = interpolate(t, [to - 0.12, to], [1, 0], clamp);
  if (t < at || t > to) return null;
  return (
    <p style={{ position: 'absolute', left: 74, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12, whiteSpace: 'nowrap', color: butter ? BUTTER : '#fff', opacity: p * q, transform: `translateY(${(1 - p) * 28}px)`, textShadow: '0 4px 24px rgba(0,0,0,0.55)' }}>
      {text}
    </p>
  );
};

/** 브라우저 창 — 창 폭(w, CSS px)을 1440에서 360까지 줄이는 판. 찍은 판은 20px마다 한 장(public/sweep). */
const WIDTHS = Array.from({ length: 55 }, (_, i) => 1440 - i * 20);
const shownW = (w: number) => 1040 * Math.sqrt(w / 1440) * 0.96;
const WIN_H = 1440;
const WIN_TOP = 446;
const Win: React.FC<{ kind: 'before' | 'after'; w: number; bar?: boolean; mark?: number }> = ({ kind, w, bar = true, mark = 0 }) => {
  const snap = WIDTHS.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), 1440);
  const W = shownW(snap);
  const left = (1080 - W) / 2;
  return (
    <div style={{ position: 'absolute', left, top: WIN_TOP, width: W, height: WIN_H, borderRadius: 22, overflow: 'hidden', background: '#fff', boxShadow: '0 30px 80px rgba(0,0,0,0.5)' }}>
      {bar && (
        <div style={{ height: 46, background: '#E9E9EB', display: 'flex', alignItems: 'center', gap: 10, paddingLeft: 18 }}>
          {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => (
            <div key={c} style={{ width: 15, height: 15, borderRadius: 8, background: c }} />
          ))}
        </div>
      )}
      <Img src={staticFile(`sweep/${kind}_${String(snap).padStart(4, '0')}.jpg`)} style={{ position: 'absolute', left: 0, top: bar ? 46 : 0, width: W, height: WIN_H }} />
      {mark > 0 && (
        <div style={{ position: 'absolute', left: 20 * (W / snap) - 10, top: (bar ? 46 : 0) + 102 * (W / snap) - 10, width: Math.min(snap - 40, 520) * (W / snap) + 20, height: 26 * (W / snap) + 20, border: `5px solid ${BUTTER}`, borderRadius: 8, opacity: mark }} />
      )}
    </div>
  );
};

/** 휴대폰(390px 실제 화면). 판 그림은 780×1688(390×844의 2배). */
const PH_RATIO = 1688 / 780;
const Phone: React.FC<{ kind: 'before' | 'after'; x: number; y: number; w: number; children?: React.ReactNode; style?: React.CSSProperties }> = ({ kind, x, y, w, children, style }) => {
  const h = w * PH_RATIO;
  const b = Math.round(w * 0.035);
  return (
    <div style={{ position: 'absolute', left: x - b, top: y - b, width: w + b * 2, height: h + b * 2, borderRadius: w * 0.11, background: '#111', boxShadow: '0 30px 70px rgba(0,0,0,0.55)', ...style }}>
      <div style={{ position: 'absolute', left: b, top: b, width: w, height: h, borderRadius: w * 0.085, overflow: 'hidden', background: '#fff' }}>
        <Img src={staticFile(`sweep/${kind}_phone390.jpg`)} style={{ width: w, height: h }} />
        {children}
      </div>
    </div>
  );
};

/** 제목 자리 테두리(버터) — 폰 화면 안 좌표(CSS px × 배율) */
const TitleMark: React.FC<{ rect: { x: number; y: number; w: number; h: number }; k: number; p: number }> = ({ rect, k, p }) => (
  <div style={{ position: 'absolute', left: rect.x * k - 8, top: rect.y * k - 8, width: rect.w * k + 16, height: (rect.h * k + 16) * p, border: `5px solid ${BUTTER}`, borderRadius: 10, opacity: p > 0 ? 1 : 0 }} />
);

// ───────────── 장면 ─────────────

/** ① 훅 0~1.5 — PC 폭 창이 줄며 제목이 꺾인다 */
const Hook: React.FC = () => {
  const t = useT();
  const w = interpolate(t, [T.shrinkFrom, T.shrinkTo], [1440, 400], { ...clamp, easing: IO });
  return (
    <AbsoluteFill>
      <Bg />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${interpolate(t, [0, T.shrinkFrom, T.shrinkFrom + 0.5], [1.75, 1.7, 1], { ...clamp, easing: IO })})`, transformOrigin: '24px 470px' }}>
        <Win kind="before" w={w} mark={interpolate(t, [0.1, 0.3, T.shrinkFrom, T.shrinkFrom + 0.15], [0, 1, 1, 0], clamp)} />
      </div>
      <Head t={t} at={0.02} to={T.shrinkFrom + 0.35} text="PC에선 한 줄" />
      <Head t={t} at={T.shrinkFrom + 0.4} text="폰에선…" butter />
      <LowShade />
    </AbsoluteFill>
  );
};

/** ② 1.5~5.3 — 폰 화면을 크게, 제목이 한 글자씩 세로로 */
const PhoneClose: React.FC = () => {
  const t = useT();
  const W = 640;
  const k = W / 390;
  const pop = interpolate(t, [T.phone, T.phone + 0.35], [0.9, 1], { ...clamp, easing: OUT });
  // 장면 심사 v1(opus) 「노란 테를 더 일찍 · 3~5초가 거의 멈춰 있음」 — 테는 1.7초부터 위에서 아래로 그어지고, 판은 제목 쪽으로 계속 다가간다
  const push = interpolate(t, [T.phone + 0.3, T.chars, T.shock], [1, 1.16, 1.3], { ...clamp, easing: IO });
  const mark = interpolate(t, [T.phone + 0.2, T.phone + 0.8], [0, 1], { ...clamp, easing: OUT });
  const pulse = [3.89, 4.03, 4.17, 4.31].reduce((a, c) => a + interpolate(t, [c, c + 0.05, c + 0.12], [0, 1, 0], clamp), 0);
  const thud = interpolate(t, [T.bent, T.bent + 0.06, T.bent + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill>
      <Bg />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${pop * push * (1 + pulse * 0.012)}) translateX(${thud * 10}px)`, transformOrigin: '34% 36%' }}>
        <Phone kind="before" x={(1080 - W) / 2} y={452} w={W}>
          <TitleMark rect={TITLE_BEFORE} k={k} p={mark} />
        </Phone>
      </div>
      <Head t={t} at={T.phone} to={T.chars - 0.05} text="폰에선…" butter />
      <Head t={t} at={T.chars} text="제목이 세로로" butter />
      <LowShade />
    </AbsoluteFill>
  );
};

/** 화면 아래(릴스 글 · 단추 자리, y 1428 밑)의 앱 글자를 덮는 그늘 — 올리기 전 검사 1차 「아래 앱 글자 자리」 */
const LowShade: React.FC = () => (
  <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(10,10,10,0) 0px, rgba(10,10,10,0) 1330px, rgba(10,10,10,0.97) 1420px, ${INK} 1920px)` }} />
);

/** 몽글 정지 그림 — 잡은 그림에서 아주 천천히 다가간다 */
/** 펠트 폰 화면 자리(1080×1920 그림 기준 · 위 880~1000 · 아래 775~955로 기울어 skewX로 맞춤 — 세 그림 모두 같은 자리) */
const Still: React.FC<{ src: string; s: number; screen?: 'before' | 'after' }> = ({ src, s, screen }) => (
  <div style={{ position: 'absolute', width: 1080, height: 1920, transform: `scale(${s})`, transformOrigin: '42% 62%' }}>
    <Img src={staticFile(`still/${src}.jpg`)} style={{ position: 'absolute', width: 1080, height: 1920 }} />
    {screen && (
      <Img src={staticFile(`sweep/${screen}_phone390.jpg`)} style={{ position: 'absolute', left: 884, top: 966, width: 138, height: 406, objectFit: 'cover', objectPosition: '0% 3%', transform: 'skewX(-13.5deg)', transformOrigin: '0 0', borderRadius: 10, mixBlendMode: 'multiply', opacity: 0.95 }} />
    )}
  </div>
);

/** 몽글 놀람 5.3~6.5 */
const Shock: React.FC = () => {
  const t = useT();
  const after = t >= T.jolt;
  const j = interpolate(t, [T.jolt, T.jolt + 0.08, T.jolt + 0.2, T.jolt + 0.32], [0, 1, -0.4, 0], clamp);
  const s = interpolate(t, [T.shock, T.sweep], [1.06, 1.14], clamp);
  return (
    <AbsoluteFill style={{ background: INK }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translateX(${-j * 22}px) rotate(${-j * 1.2}deg)` }}>
        <Still src={after ? 'i_shock' : 'i_phone'} s={s} screen="before" />
      </div>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.6) 0%, rgba(10,10,10,0) 30%)' }} />
      <Head t={t} at={T.jolt} text="한 글자씩 세로로" />
    </AbsoluteFill>
  );
};

/** ③ 6.5~9.25 — 고치기 전 창을 천천히 줄인다 */
const Sweep: React.FC = () => {
  const t = useT();
  const w = interpolate(t, [T.sweepA, T.sweepB], [1440, 360], { ...clamp, easing: IO });
  const thud = interpolate(t, [T.collapse, T.collapse + 0.06, T.collapse + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill>
      <Bg />
      <div style={{ position: 'absolute', inset: 0, transform: `translateY(${thud * 8}px)` }}>
        <Win kind="before" w={w} />
      </div>
      <Head t={t} at={T.sweep} to={T.near - 0.05} text="창을 줄여 보니" />
      <Head t={t} at={T.near} to={T.collapse - 0.05} text="폰 크기 가까이" />
      <Head t={t} at={T.collapse} text="제목이 무너짐" butter />
      <LowShade />
    </AbsoluteFill>
  );
};

/** ④ 9.25~12.85 — 고친 창: 끝까지 줄여도 한 줄 · 붙인 한 줄 */
const Fix: React.FC = () => {
  const t = useT();
  const w = interpolate(t, [T.fixA, T.fixB], [1440, 360], { ...clamp, easing: IO });
  const lineP = interpolate(t, [T.line - 0.1, T.line + 0.25], [0, 1], { ...clamp, easing: OUT });
  return (
    <AbsoluteFill>
      <Bg />
      <Win kind="after" w={w} />
      <AbsoluteFill style={{ background: `linear-gradient(0deg, rgba(10,10,10,${0.94 * lineP}) 0%, rgba(10,10,10,${0.9 * lineP}) 44%, rgba(10,10,10,0) 56%)` }} />
      <Head t={t} at={T.fix} to={T.allFixed - 0.05} text="새 대화창에 세 번" />
      <Head t={t} at={T.allFixed} text="세 번 다 고침" butter />
      <div style={{ position: 'absolute', left: 74, top: 1240, width: 860, opacity: lineP, transform: `translateY(${(1 - lineP) * 24}px)` }}>
        <p style={{ margin: 0, fontFamily: KO, fontSize: 58, fontWeight: 700, lineHeight: 1.3, letterSpacing: '-0.03em', color: '#fff', textShadow: '0 3px 16px rgba(0,0,0,0.6)' }}>
          <span style={{ fontSize: 42, fontWeight: 700, color: BUTTER }}>붙인 한 줄</span>
          <br />
          「창 폭을 폰 크기(360)까지 줄여 가며
          <br />
          꺾이는 곳을 찾아 고쳐 줘」
        </p>
      </div>
      <LowShade />
    </AbsoluteFill>
  );
};

/** ⑤ 12.85~15.8 — 폰 두 대(전 · 후) */
const Side: React.FC = () => {
  const t = useT();
  const W = 380;
  const k = W / 390;
  const a = interpolate(t, [T.side, T.side + 0.3], [0, 1], { ...clamp, easing: OUT });
  const b = interpolate(t, [T.side + 0.2, T.side + 0.5], [0, 1], { ...clamp, easing: OUT });
  const mark = interpolate(t, [T.oneLine - 0.15, T.oneLine + 0.2], [0, 1], { ...clamp, easing: OUT });
  const y = 470;
  return (
    <AbsoluteFill>
      <Bg />
      <Phone kind="before" x={90} y={y} w={W} style={{ opacity: a, transform: `translateY(${(1 - a) * 40}px)` }}>
        <TitleMark rect={TITLE_BEFORE} k={k} p={mark} />
      </Phone>
      <Phone kind="after" x={1080 - 170 - W} y={y} w={W} style={{ opacity: b, transform: `translateY(${(1 - b) * 40}px)` }}>
        <TitleMark rect={TITLE_AFTER} k={k} p={mark} />
      </Phone>
      <p style={{ position: 'absolute', left: 90, width: W, top: y + W * PH_RATIO + 30, margin: 0, textAlign: 'center', fontFamily: KO, fontSize: 52, fontWeight: 800, color: '#fff', opacity: a }}>고치기 전</p>
      <p style={{ position: 'absolute', left: 1080 - 170 - W, width: W, top: y + W * PH_RATIO + 30, margin: 0, textAlign: 'center', fontFamily: KO, fontSize: 52, fontWeight: 800, color: BUTTER, opacity: b }}>고친 뒤</p>
      <Head t={t} at={T.side} to={T.oneLine - 0.05} text="끝까지 줄여도" />
      <Head t={t} at={T.oneLine} text="제목은 한 줄" butter />
    </AbsoluteFill>
  );
};

/** ⑥-1 15.8~16.9 몽글 기쁨 */
const Happy: React.FC = () => {
  const t = useT();
  const after = t >= T.bounce;
  const j = interpolate(t, [T.bounce, T.bounce + 0.12, T.bounce + 0.26, T.bounce + 0.4, T.bounce + 0.52], [0, 1, 0, 0.6, 0], clamp);
  const s = interpolate(t, [T.happy, T.wipe], [1.08, 1.14], clamp);
  return (
    <AbsoluteFill style={{ background: INK }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-j * 26}px)` }}>
        <Still src={after ? 'i_happy' : 'i_phone'} s={s} screen="after" />
      </div>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.6) 0%, rgba(10,10,10,0) 30%)' }} />
      <Head t={t} at={T.happy} text="AI가 만든 화면은" />
    </AbsoluteFill>
  );
};

/** ⑥-2 16.9~18.9 — 한 대의 폰에서 가운데 선을 밀어 전 → 후 */
const Wipe: React.FC = () => {
  const t = useT();
  const W = 640;
  const k = W / 390;
  const x = (1080 - W) / 2;
  const p = interpolate(t, [T.wipeA, T.wipeB], [0, 1], { ...clamp, easing: IO });
  const h = W * PH_RATIO;
  return (
    <AbsoluteFill>
      <Bg />
      <Phone kind="before" x={x} y={452} w={W}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: W * p, height: h, overflow: 'hidden' }}>
          <Img src={staticFile('sweep/after_phone390.jpg')} style={{ width: W, height: h }} />
          <TitleMark rect={TITLE_AFTER} k={k} p={interpolate(t, [T.wipeB, T.wipeB + 0.25], [0, 1], clamp)} />
        </div>
        <div style={{ position: 'absolute', left: W * p - 4, top: 0, width: 8, height: h, background: BUTTER, opacity: p > 0 && p < 1 ? 1 : 0 }} />
      </Phone>
      <Head t={t} at={T.wipe} text="폰 크기까지 줄여 보기" butter size={96} />
      <LowShade />
    </AbsoluteFill>
  );
};

/** ⑦ 자료 안내 18.9~ */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT();
  const post = ending === 'post';
  const W = 360;
  const k = W / 390;
  const a = interpolate(t, [T.cta, T.cta + 0.3], [0, 1], { ...clamp, easing: OUT });
  const drift = interpolate(t, [T.cta, T.cta + 3.6], [1, 1.06], clamp);
  const hits = post ? [TG.pdf, TG.word] : [T.word, T.pdf];
  const kick = hits.reduce((acc, h) => acc + interpolate(t, [h, h + 0.08, h + 0.3], [0, 1, 0], clamp), 0);
  return (
    <AbsoluteFill>
      <Bg dim={0.32} />
      <Phone kind="before" x={96} y={290} w={W} style={{ opacity: a, transform: `scale(${drift})`, transformOrigin: '50% 0%' }}>
        <TitleMark rect={TITLE_BEFORE} k={k} p={1} />
      </Phone>
      <Phone kind="after" x={1080 - 196 - W} y={290} w={W} style={{ opacity: a, transform: `scale(${drift + kick * 0.04})`, transformOrigin: '50% 0%' }}>
        <TitleMark rect={TITLE_AFTER} k={k} p={1} />
      </Phone>
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0, opacity: a }}>
        <path d="M 474 680 L 508 680 M 494 664 L 510 680 L 494 696" stroke={BUTTER} strokeWidth={9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <Head t={t} at={T.cta + 0.1} text="한 줄 + 점검표 PDF" top={1196} size={88} />
      <Head t={t} at={post ? TG.word - 0.1 : T.word - 0.1} text={post ? '게시글 주소에서' : '댓글에 「폰」'} butter top={1312} size={96} />
    </AbsoluteFill>
  );
};

// ───────────── 본편 ─────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name} layout="none">
      <Abs at={a}>{el}</Abs>
    </Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [0, 0.4], [0.5, 1], clamp);
    const duck = 1 - (1 - BGM.duck / BGM.vol) * interpolate(s, [T.shock - 0.05, T.shock + 0.1, T.sweep - 0.1, T.sweep + 0.1], [0, 1, 1, 0], clamp) * 0.5;
    const tail = interpolate(s, [end - 0.3, end + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * duck * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.phone, '훅 · PC에선 한 줄 → 창 줄임', <Hook />)}
      {seq(T.phone, T.shock, '폰 화면 · 제목이 세로로', <PhoneClose />)}
      {seq(T.shock, T.sweep, '몽글 놀람', <Shock />)}
      {seq(T.sweep, T.fix, '창 줄임 · 무너짐', <Sweep />)}
      {seq(T.fix, T.side, '고친 창 · 한 줄 붙여 세 번', <Fix />)}
      {seq(T.side, T.happy, '전후 폰 두 대', <Side />)}
      {seq(T.happy, T.wipe, '몽글 기쁨', <Happy />)}
      {seq(T.wipe, T.cta, '가운데 선 밀기 · 폰 크기까지', <Wipe />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내" layout="none">
        <Abs at={T.cta}>
          <Cta ending={ending} />
        </Abs>
      </Sequence>
      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => bgmVol(f)} />}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {sfx.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={F(s.at)} name={`효과음 ${s.file}`}>
          <Audio src={staticFile(`sfx/${s.file}.wav`)} volume={MASTER * s.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** 시퀀스 안에서도 장면이 본편 기준 초(useT)를 쓰게 시작 초를 넘겨 준다 */
const Abs: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => (
  <TimeCtx.Provider value={at}>
    <AbsoluteFill>{children}</AbsoluteFill>
  </TimeCtx.Provider>
);

/** 핵심 장면(장면 심사) — 시청자가 보는 그대로 0~5.3초 */
export const Scene: React.FC = () => <Film />;
