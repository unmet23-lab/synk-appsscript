// 「카페에서 찍은 영상, 목소리만 남기기 — Inworld Voice Isolator」 본편 — 완전 초보 개편 네 번째 도구 소개 편(장부 Y103, 12-03 07시 회차).
// 몽글이는 Omni 1.2 Flash 샷(영상칸/), 나머지는 범수 보이스오버와 실제 도구 화면 · 도구가 낸 소리 그대로다. 파형은 그 소리를 잰 값(src/ig/wave.ts)이다.
// 화면 결: 위 큰 글자가 곧 말(GPT 이미지 손글씨 · public/hand) · 검정 · 흰 + 버터 한 색. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
// 지난 두 편(Y97 검정 바탕 · Y100 버터 바탕)과 가르려고 카드 칸 바탕은 크림 종이색이다.
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { HAND } from './hand';
import { BGM, LEN, LEN_CLIP, LEN_POST, REC, SFX, SFX_END, T, TCLIP, TG, VO } from './timeline';
import { BIN, SPAN, WAVE } from './wave';

export type Ending_ = 'dm' | 'post' | 'clip';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const TOTAL_CLIP = F(LEN_CLIP);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const PAPER = '#F2ECE1';
const GRAY = '#8B8478';
const LEFT = 79;
const MASTER = 0.8;

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
/** 시퀀스 안에서 지금 시각(초, 편 전체 기준). */
const useT = (start: number) => useCurrentFrame() / FPS + start;

// ───────────────────────── 부품 ─────────────────────────

/** 손글씨(public/hand) — h는 글자 높이, 폭이 maxW를 넘으면 줄인다. 들어올 때 한 번 튀어 오른다. */
const Hand: React.FC<{ t: number; at: number; n: string; top: number; left?: number; h?: number; color?: 'ink' | 'white' | 'butter'; out?: number; center?: boolean; maxW?: number; style?: React.CSSProperties }> = ({ t, at, n, top, left = LEFT - 6, h = 104, color = 'ink', out, center = false, maxW = 846, style }) => {
  const [w0, h0] = HAND[n];
  const k = Math.min(h / h0, maxW / w0);
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.86, 1.05, 1], clamp);
  const w = w0 * k;
  return (
    <Img
      src={staticFile(`hand/${n}_${color}.png`)}
      style={{ position: 'absolute', left: center ? 492 - w / 2 : left, top: top + (h - h0 * k) / 2, width: w, height: h0 * k, opacity: a, transform: `scale(${pop})`, transformOrigin: center ? '50% 60%' : '0% 60%', filter: color === 'ink' ? undefined : 'drop-shadow(0 4px 14px rgba(10,10,10,0.6))', ...style }}
    />
  );
};

const TopShade: React.FC<{ solid: number; fade: number; o?: number }> = ({ solid, fade, o = 1 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.7) 0, rgba(10,10,10,0.55) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

const AiBadge: React.FC<{ top?: number }> = ({ top = 568 }) => (
  <div style={{ position: 'absolute', right: 168, top, padding: '8px 18px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.74)', border: '1px solid rgba(255,255,255,0.28)', fontFamily: KO, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, color: WHITE, whiteSpace: 'nowrap' }}>
    AI 캐릭터(가상인물)
  </div>
);

const ShiftTag: React.FC = () => (
  <div style={{ position: 'absolute', left: 84, top: 286, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    SYNK SHIFT<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI 실전교육</span>
  </div>
);

/** 몽글이 Omni 샷(720×1280을 화면 가득) — 소리는 끈다. */
const Shot: React.FC<{ vid: string; from?: number; zoom?: number; ox?: number; oy?: number }> = ({ vid, from = 0, zoom = 1, ox = 540, oy = 1150 }) => (
  <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 파형 — 40ms 칸 봉우리(0~1)를 가운데 대칭 막대로. a~b초만, show(0~1)만큼 왼쪽부터. */
const Wave: React.FC<{ data: readonly number[]; w: number; h: number; color: string; a?: number; b?: number; show?: number; floor?: number }> = ({ data, w, h, color, a = 0, b = SPAN.len, show = 1, floor = 0.02 }) => {
  const i0 = Math.floor(a / BIN), i1 = Math.min(data.length, Math.ceil(b / BIN));
  const n = i1 - i0, step = w / n, bw = Math.max(2, step * 0.62);
  const lim = Math.round(n * show);
  return (
    <div style={{ position: 'relative', width: w, height: h }}>
      {data.slice(i0, i1).map((v, i) =>
        i >= lim ? null : <div key={i} style={{ position: 'absolute', left: i * step + (step - bw) / 2, top: h / 2 - Math.max(floor, v) * h * 0.48, width: bw, height: Math.max(floor, v) * h * 0.96, borderRadius: bw / 2, backgroundColor: color }} />,
      )}
    </div>
  );
};
const X = (s: number, w: number, a = 0, b: number = SPAN.len) => ((s - a) / (b - a)) * w;

/** 녹음 카드 — 넣은 녹음(회색 · 시끄러움) 위로 선이 지나가면 같은 자리에 도구가 낸 소리(먹색). play는 지금 녹음 속 시각(재생 줄). */
const RecCard: React.FC<{ p: number; play: number; b?: number; w?: number; h?: number; style?: React.CSSProperties; label?: boolean; t: number }> = ({ p, play, b = SPAN.len, w = 900, h = 300, style, label = true, t }) => (
  <div style={{ position: 'absolute', left: 90, width: w + 60, height: h + 132, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.95)', boxShadow: '0 16px 44px rgba(0,0,0,0.42)', ...style }}>
    <div style={{ position: 'absolute', left: 30, top: 58 }}>
      <div style={{ position: 'absolute', clipPath: `inset(0 0 0 ${p * 100}%)` }}><Wave data={WAVE.before} w={w} h={h} color={GRAY} b={b} /></div>
      <div style={{ position: 'absolute', clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}><Wave data={WAVE.voice} w={w} h={h} color={INK} b={b} /></div>
      {p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * w - 4, top: -24, width: 8, height: h + 48, backgroundColor: BUTTER, borderRadius: 4 }} />}
      {play > 0 && play < b && <div style={{ position: 'absolute', left: X(play, w, 0, b) - 2, top: -10, width: 4, height: h + 20, backgroundColor: 'rgba(10,10,10,0.35)' }} />}
    </div>
    {label && <Hand t={t} at={-1} n="ai" top={-58} left={12} h={44} color="white" />}
  </div>
);

/** 실제 화면 카드 — 도구 화면이 밝아 그림자만. */
const Card: React.FC<{ w: number; h: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ w, h, style, children }) => (
  <div style={{ position: 'absolute', width: w, height: h, overflow: 'hidden', borderRadius: 22, backgroundColor: '#f6f5f2', boxShadow: '0 14px 44px rgba(60,40,0,0.35)', ...style }}>{children}</div>
);

/** 원본 px 상자를 카드 안 자리로 — 버터 테. */
const Box: React.FC<{ p: number; k: number; r: { x: number; y: number; w: number; h: number }; dy?: number; pad?: number }> = ({ p, k, r, dy = 0, pad = 6 }) =>
  p <= 0 ? null : <div style={{ position: 'absolute', left: r.x * k - pad, top: (r.y - dy) * k - pad, width: r.w * k + pad * 2, height: r.h * k + pad * 2, border: `9px solid ${BUTTER}`, borderRadius: 18, opacity: p, transform: `scale(${1.05 - 0.05 * p})` }} />;

/** 누르는 자리 — 손가락 끝 동그라미가 한 번 눌리고 퍼진다(커서는 화면에 찍히지 않아 편집에서 그린다 · 누른 자리는 events.json). */
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const a = interpolate(t, [at - 0.25, at, at + 0.6, at + 0.8], [0, 1, 1, 0], clamp);
  const s = interpolate(t, [at, at + 0.35], [0, 1], { ...clamp, easing: OUT });
  if (a <= 0) return null;
  return (
    <>
      <div style={{ position: 'absolute', left: x - 36, top: y - 36, width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(10,10,10,0.6)', border: `5px solid ${WHITE}`, opacity: a * (1 - 0.4 * s), transform: `scale(${1 - 0.15 * s})` }} />
      {s > 0 && s < 1 && <div style={{ position: 'absolute', left: x - 36 - 40 * s, top: y - 36 - 40 * s, width: 72 + 80 * s, height: 72 + 80 * s, borderRadius: 999, border: `6px solid ${BUTTER}`, opacity: 1 - s }} />}
    </>
  );
};

// ───────────────────────── 장면 ─────────────────────────

/** 녹음 중 표시 — 빨간 점이 숨 쉬듯 커졌다 작아진다(녹음 앱의 그 점 · 글자 없음). */
const RecDot: React.FC<{ t: number; left: number; top: number }> = ({ t, left, top }) => {
  const s = 0.85 + 0.15 * Math.sin(t * Math.PI * 2 * 1.2);
  return <div style={{ position: 'absolute', left, top, width: 34, height: 34, borderRadius: 17, backgroundColor: '#E5322D', transform: `scale(${s})`, boxShadow: '0 0 0 6px rgba(229,50,45,0.18)' }} />;
};

/** ① 결과 먼저 — 카페에서 몽글이가 휴대폰으로 자기를 찍는 장면(Omni amb 3.15초부터 — 시끄러운 소리에 고개를 기울이며 입을 일자로 찡그린다) 위 녹음 카드:
 *  시끄러운 녹음 위로 선이 지나가며 같은 자리에서 깨끗해진다. 첫 컷 눈 v2 「녹음 표시가 없다 · 몽글이가 굳어 보인다」로 빨간 점과 찡그리는 구간을 썼다. */
export const Hook: React.FC<{ bare?: boolean; clip?: boolean }> = ({ bare = false, clip = false }) => {
  const t = useT(0);
  const p = interpolate(t, [T.wipe, T.wipe + 0.45], [0, 1], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="amb.mp4" from={3.15} zoom={1.02 + 0.03 * interpolate(t, [0, T.o1], [0, 1], clamp)} ox={600} oy={1000} />
      <TopShade solid={120} fade={560} o={0.55} />
      {clip && <AiBadge top={576} />}
      <RecCard t={t} p={p} play={t} h={240} style={{ top: 1330, opacity: appear(t, 0, 0.15) }} />
      <RecDot t={t} left={980} top={1346} />
      {!bare && <Hand t={t} at={-1} n="h0" top={282} h={104} color="white" center maxW={860} />}
      {!bare && <Hand t={t} at={T.clean} n="h1" top={404} h={150} color="white" center maxW={840} />}
    </AbsoluteFill>
  );
};

/** ①-2 반전 — 「다시 들어 보니」: 깨끗해진 녹음에서 옆자리 통화(「여보세요? 어, 김 부장!」)만 또렷하게 들리고, 헤드폰 쓴 몽글이가 굳는다(Omni o1).
 *  장면 심사 v3 「김 부장님만 또렷은 누구 목소리인지 헷갈린다」로 「옆자리 통화만 또렷」, 첫 컷 눈 v2 「헤드폰이 갑자기 생긴다」로 위에 「다시 들어 보니」. */
export const Freeze: React.FC<{ bare?: boolean; clip?: boolean }> = ({ bare = false, clip = false }) => {
  const t = useT(T.o1);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o1.mp4" from={0} zoom={1.12 + 0.05 * interpolate(t, [T.o1, T.cmp], [0, 1], clamp)} ox={540} oy={1000} />
      <TopShade solid={140} fade={600} o={0.5} />
      {clip && <AiBadge top={576} />}
      {!bare && <Hand t={t} at={T.o1 + 0.04} n="x2" top={282} h={100} color="white" center maxW={860} />}
      {!bare && <Hand t={t} at={T.o1 + 0.2} n="h3" top={400} h={150} color="butter" center maxW={900} />}
    </AbsoluteFill>
  );
};

/** ② 왜 그런가 — 넣은 녹음과 도구가 낸 소리를 위아래로: 카페 소리는 사라지고 내 목소리와 옆자리 통화는 그대로. */
const Compare: React.FC = () => {
  const t = useT(T.cmp);
  const W = 880, H = 210;
  const row = (y: number, a: number, label: string, data: readonly number[], color: string, children?: React.ReactNode) => (
    <div style={{ position: 'absolute', left: 70, top: y + (1 - a) * 30, opacity: a, width: 940 }}>
      <Hand t={t} at={-1} n={label} top={0} left={6} h={60} />
      <div style={{ position: 'absolute', left: 0, top: 78, width: 940, height: H + 50, borderRadius: 26, backgroundColor: WHITE, boxShadow: '0 12px 34px rgba(60,40,0,0.22)' }}>
        <div style={{ position: 'absolute', left: 30, top: 25 }}>{children}<Wave data={data} w={W} h={H} color={color} /></div>
      </div>
    </div>
  );
  const nb = appear(t, T.nb, 0.25);
  const scan = interpolate(t, [T.cmp + 0.2, T.tool - 0.1], [0, 1], clamp); // 재생 줄(정지 구간 검사 「거의 멈춤」)
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER, transform: `scale(${1 + 0.05 * interpolate(t, [T.cmp, T.tool], [0, 1], clamp)})`, transformOrigin: '540px 280px' }}>
      <Hand t={t} at={T.cmp + 0.05} n="c1" top={270} h={100} />
      <Hand t={t} at={T.nb} n="c2" top={384} h={118} />
      {row(540, appear(t, T.cmp, 0.25), 'a1', WAVE.before, GRAY)}
      {row(905, appear(t, T.after, 0.25), 'a2', WAVE.voice, INK, nb > 0 ? <div style={{ position: 'absolute', left: X(SPAN.nb[0], W) - 8, top: -12, width: X(SPAN.nb[1], W) - X(SPAN.nb[0], W) + 16, height: H + 24, borderRadius: 18, backgroundColor: BUTTER, opacity: nb }} /> : null)}
      <div style={{ position: 'absolute', left: 70 + 30 + scan * W - 3, top: 600, width: 6, height: 660, backgroundColor: 'rgba(10,10,10,0.55)', borderRadius: 3, opacity: scan > 0 && scan < 1 ? 1 : 0 }} />
      <Hand t={t} at={T.after + 0.2} n="lb_me" top={1250} left={70 + 30 + X(0.25, W) - 10} h={54} />
      <Hand t={t} at={T.nb + 0.1} n="lb_nb2" top={1250} left={70 + 30 + X(SPAN.nb[0], W) + 40} h={54} />
    </AbsoluteFill>
  );
};

/** ③ 한 문장 — 도구의 실제 첫 화면(설치 · 로그인 없이 연 PC 크롬). */
const Tool: React.FC = () => {
  const t = useT(T.tool);
  const k = 855 / 1080;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.tool + 0.03} n="o1" top={278} h={112} />
      <Hand t={t} at={T.free} n="o2" top={396} h={122} />
      <Card w={855} h={680 * k} style={{ left: 65, top: 560 + (1 - appear(t, T.tool, 0.25)) * 40, opacity: appear(t, T.tool, 0.25), transform: `scale(${1 + 0.02 * interpolate(t, [T.tool, T.use], [0, 1], clamp)})`, transformOrigin: '427px 200px' }}>
        <div style={{ position: 'absolute', left: 0, top: -170 * k * interpolate(t, [T.tool + 0.6, T.use], [0, 1], { ...clamp, easing: IN_OUT }), width: 855 }}>
          <Img src={staticFile('img/ui_open.jpg')} style={{ width: 855, height: 1500 * k }} />
          <Box p={appear(t, T.tool + 0.5, 0.2)} k={k} r={{ x: 20, y: 140, w: 1010, h: 88 }} pad={2} />
        </div>
      </Card>
      <Hand t={t} at={T.nolog} n="o3" top={1236} h={84} />
    </AbsoluteFill>
  );
};

/** ④ 쓰는 법 — 실제 녹화(w1)를 2.6배로: 파일을 올리고 → 노란 단추를 누르고 → 결과 두 칸(목소리 · 지운 소리). */
const Use: React.FC = () => {
  const t = useT(T.use);
  // 카드는 크게(855) 두고 녹화의 보이는 자리를 옮긴다 — 올리기 · 단추 때는 y 330부터, 결과가 뜨면 y 960부터(첫 렌더에서 카드가 작아 글씨가 안 보였다).
  const W = 855;
  const k = W / REC.w;
  const vis = 960;
  const dy = 330 + (960 - 330) * interpolate(t, [T.done + 0.14, T.done + 0.5], [0, 1], { ...clamp, easing: IN_OUT });
  const by = (REC.button.y + REC.button.h / 2 - dy) * k;
  const bx = (REC.button.x + REC.button.w / 2) * k;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.use + 0.04} n="u1" top={278} h={108} out={T.local} />
      <Hand t={t} at={T.btn} n="u2" top={392} h={118} out={T.local} />
      <Hand t={t} at={T.local} n="u3" top={300} h={100} maxW={900} />
      <Card w={W} h={vis * k} style={{ left: 65, top: 548 + (1 - appear(t, T.use, 0.2)) * 30, opacity: appear(t, T.use, 0.2), transform: `scale(${1 + 0.04 * interpolate(t, [T.use, T.num], [0, 1], clamp)})`, transformOrigin: '427px 300px' }}>
        <div style={{ position: 'absolute', left: 0, top: -dy * k }}>
          <OffthreadVideo src={staticFile(REC.src)} muted playbackRate={REC.rate} trimBefore={F(REC.from)} style={{ width: W, height: REC.h * k }} />
        </div>
        <Box p={interpolate(t, [T.use + 0.15, T.use + 0.3, T.use + 0.45, T.use + 0.55], [0, 1, 1, 0], clamp)} k={k} r={REC.upload} dy={dy} pad={2} />
        <Box p={interpolate(t, [T.use + 0.45, T.use + 0.55, T.tap - 0.1, T.tap], [0, 1, 1, 0], clamp) * (0.75 + 0.25 * Math.sin((t - T.use) * Math.PI * 4))} k={k} r={REC.file} dy={dy} pad={2} />
        <Box p={interpolate(t, [T.btn, T.btn + 0.15, T.done, T.done + 0.1], [0, 1, 1, 0], clamp)} k={k} r={REC.button} dy={dy} pad={4} />
        <Box p={appear(t, T.done + 0.5, 0.2)} k={k} r={REC.result} dy={dy} pad={2} />
        <Tap t={t} at={T.tap} x={bx} y={by} />
      </Card>
      <div style={{ position: 'absolute', left: 0, top: 1350, width: 1080, textAlign: 'center', opacity: appear(t, T.use + 0.2), fontFamily: KO, fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em', color: INK }}>
        huggingface.co/spaces/mrfakename/voice-isolator-webgpu
      </div>
    </AbsoluteFill>
  );
};

/** ⑤ 숫자 — 넣은 녹음과 도구가 낸 소리를 크게, 말 없는 자리(버터 테)에서 카페 소리가 거의 0이 된다(52~53dB ≒ 400분의 1). */
const QUIET: [number, number][] = [[0, SPAN.me[0]], [SPAN.me[1], SPAN.nb[0]], [SPAN.nb[1], SPAN.len]];
const Num: React.FC = () => {
  const t = useT(T.num);
  const W = 900, H = 230;
  const mark = appear(t, T.num + 0.5, 0.3);
  const row = (y: number, a: number, label: string, data: readonly number[], color: string) => (
    <div style={{ position: 'absolute', left: 90, top: y + (1 - a) * 24, opacity: a }}>
      <Hand t={t} at={-1} n={label} top={0} left={0} h={56} color="white" />
      <div style={{ position: 'absolute', left: 0, top: 80 }}>
        {QUIET.map(([qa, qb], i) => (
          <div key={i} style={{ position: 'absolute', left: X(qa, W) - 4, top: -10, width: X(qb, W) - X(qa, W) + 8, height: H + 20, border: `6px solid ${BUTTER}`, borderRadius: 14, opacity: mark }} />
        ))}
        <Wave data={data} w={W} h={H} color={color} />
      </div>
    </div>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: INK, transform: `scale(${1 + 0.025 * interpolate(t, [T.num, T.trap], [0, 1], clamp)})`, transformOrigin: '540px 900px' }}>
      <Hand t={t} at={T.num + 0.04} n="q1" top={278} h={100} color="white" maxW={900} />
      <Hand t={t} at={T.ratio} n="q2" top={392} h={124} color="butter" maxW={900} />
      {row(600, appear(t, T.num, 0.25), 'a1', WAVE.before, '#B9B2A6')}
      {row(1000, appear(t, T.num + 0.2, 0.25), 'a2', WAVE.voice, WHITE)}
    </AbsoluteFill>
  );
};

/** ⑥ 함정 — 카페에서 휴대폰 쪽으로 몸을 기울이는 몽글이(Omni ambb 3.9초부터): 사람 목소리는 내 것이 아니어도 남긴다.
 *  올리기 전 검사 「같은 그림의 컷이 2번(2.08 · 16.67초)」로 굳은 몽글이(o1)를 첫머리에만 쓴다. */
const Trap: React.FC<{ clip?: boolean }> = ({ clip = false }) => {
  const t = useT(T.trap);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="ambb.mp4" from={3.9} zoom={1.32 + 0.05 * interpolate(t, [T.trap, T.fix], [0, 1], clamp)} ox={690} oy={1040} />
      <TopShade solid={420} fade={700} />
      {clip && <AiBadge top={530} />}
      <Hand t={t} at={T.trap + 0.04} n="g1" top={280} h={104} color="white" />
      <Hand t={t} at={T.notmine} n="g2" top={392} h={118} color="butter" />
    </AbsoluteFill>
  );
};

/** ⑦ 고치는 법 — 도구가 낸 소리에서 손잡이가 내 말 끝으로 와 옆자리 통화 자리를 잘라 낸다(휴대폰 영상 앱의 자르기). */
const Fix: React.FC = () => {
  const t = useT(T.fix);
  const W = 880, H = 300;
  const u = interpolate(t, [T.cutText + 0.1, T.cut + 0.3], [0, 1], { ...clamp, easing: IN_OUT });
  const hx = X(SPAN.len, W) + (X(1.95, W) - X(SPAN.len, W)) * u;
  const g = interpolate(t, [T.gone, T.gone + 0.35], [0, 1], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.cutText} n="k1" top={278} h={104} />
      <Hand t={t} at={T.cutText + 0.15} n="k2" top={392} h={124} />
      <div style={{ position: 'absolute', left: 70, top: 600 + (1 - appear(t, T.fix, 0.25)) * 30, opacity: appear(t, T.fix, 0.25), width: 940, height: H + 70, borderRadius: 28, backgroundColor: WHITE, boxShadow: '0 12px 34px rgba(60,40,0,0.22)' }}>
        <div style={{ position: 'absolute', left: 30, top: 35, width: W, height: H }}>
          <div style={{ position: 'absolute', clipPath: `inset(0 ${W - hx}px 0 0)` }}><Wave data={WAVE.voice} w={W} h={H} color={INK} /></div>
          <div style={{ position: 'absolute', clipPath: `inset(0 0 0 ${hx}px)`, opacity: 0.32 * (1 - g), transform: `translateY(${g * 90}px)` }}><Wave data={WAVE.voice} w={W} h={H} color={INK} /></div>
          {g < 1 && <div style={{ position: 'absolute', left: X(SPAN.nb[0], W) - 6, top: -10, width: X(SPAN.nb[1], W) - X(SPAN.nb[0], W) + 12, height: H + 20, borderRadius: 16, border: `6px solid ${BUTTER}`, opacity: (1 - g) * appear(t, T.fix + 0.1) , transform: `translateY(${g * 90}px)` }} />}
          <div style={{ position: 'absolute', left: hx - 14, top: -30, width: 28, height: H + 60, borderRadius: 10, backgroundColor: BUTTER, border: `5px solid ${INK}` }} />
        </div>
      </div>
      <Hand t={t} at={T.fix + 0.2} n="lb_me" top={1000} left={70 + 30 + X(0.25, W) - 10} h={54} />
      <Hand t={t} at={T.fix + 0.25} n="lb_nb2" top={1000} left={70 + 30 + X(SPAN.nb[0], W) + 40} h={54} out={T.gone + 0.2} />
      <Hand t={t} at={T.cutText + 0.35} n="q4" top={1150} h={92} maxW={900} />
    </AbsoluteFill>
  );
};

/** ⑧ 기쁨 — 헤드폰 쓴 몽글이가 웃으며 뛴다(Omni m1). */
const Joy: React.FC<{ clip?: boolean }> = ({ clip = false }) => {
  const t = useT(T.joy);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="m1.mp4" from={0.25} zoom={1.08 + 0.04 * interpolate(t, [T.joy, T.again], [0, 1], clamp)} ox={600} oy={1100} />
      {clip && <AiBadge top={286} />}
    </AbsoluteFill>
  );
};

/** ⑨ 전후를 다시 크게 — 같은 카페 장면 · 같은 녹음 카드(내 말까지만 잘라 낸 판), 선이 지나가며 깨끗해진다 + 「카페 소리 400분의 1」. */
const Again: React.FC<{ clip?: boolean }> = ({ clip = false }) => {
  const t = useT(T.again);
  const p = interpolate(t, [T.againWipe, T.againWipe + 0.45], [0, 1], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="amb.mp4" from={3.6} zoom={1.1 + 0.04 * interpolate(t, [T.again, T.cta], [0, 1], clamp)} ox={640} oy={980} />
      <TopShade solid={160} fade={620} o={0.6} />
      {clip && <AiBadge top={468} />}
      <RecCard t={t} p={p} play={t - T.again} b={1.95} h={240} style={{ top: 1330, opacity: appear(t, T.again, 0.15) }} />
      <Hand t={t} at={T.again + 0.08} n="q3" top={300} h={140} color="white" center maxW={820} />
    </AbsoluteFill>
  );
};

/** ⑩ 자료 안내 — 위 두 줄(인스타 「PDF 한 장 DM으로 / 댓글에 잡음 남기면」 · 게시글판 「녹음별로 쓰는 법 / 자료 주소는 게시글에」)과
 *  받을 자료 PDF 첫 장(큰 「1/400」 — 이 편의 핵심 숫자)을 카드로. 이해 시험 r1 「끝이 흐지부지」 · 올리기 전 검사 「웃는 몽글이(m1)가 두 번」으로 바꿨다. */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT(T.cta);
  const isClip = ending === 'clip';
  const len = isClip ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const post = ending === 'post';
  const a = appear(t, T.cta + 0.05, 0.3);
  const word = isClip ? TCLIP.word : post ? TG.word : T.word;
  const arrow = isClip ? appear(t, word + 0.08, 0.25) : 0;
  const W = isClip ? 390 : 430;
  const H = (W * 1920) / 1080;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      {isClip ? (
        <>
          <div style={{ position: 'absolute', left: LEFT, top: 286 + (1 - appear(t, T.cta + 0.05)) * 20, opacity: appear(t, T.cta + 0.05), fontFamily: KO, fontSize: 60, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.15, color: INK, whiteSpace: 'nowrap' }}>
            무료 웹 주소와 녹음별 정리본
          </div>
          <div style={{ position: 'absolute', left: LEFT, top: 374 + (1 - appear(t, word)) * 20, opacity: appear(t, word), fontFamily: KO, fontSize: 78, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.15, color: INK, whiteSpace: 'nowrap' }}>
            <span style={{ color: '#A66A00' }}>아래 블로그</span>에 정리했어요
          </div>
        </>
      ) : (
        <>
          <Hand t={t} at={post ? T.cta + 0.1 : T.pdf} n={post ? 't1' : 't4'} top={296} h={104} />
          <Hand t={t} at={post ? TG.word : T.word} n={post ? 't5' : 't2'} top={410} h={112} />
        </>
      )}
      <div style={{ position: 'absolute', left: isClip ? 540 - W / 2 : 540 - W / 2 - 48, top: isClip ? 496 + (1 - a) * 30 : 560 + (1 - a) * 40, width: W, height: H, opacity: a, borderRadius: 22, overflow: 'hidden', boxShadow: '0 18px 48px rgba(60,40,0,0.35)', transform: `scale(${1 + 0.05 * interpolate(t, [T.cta, end], [0, 1], clamp)})`, transformOrigin: '50% 30%' }}>
        {/* PDF 쪽 머리줄(흰 계정 이름 · 쪽 표시)은 잘라 보인다 — 올리기 전 검사 「그림 위 흰 기본 글자」 */}
        <div style={{ position: 'absolute', left: 0, top: -H * 0.065 - H * interpolate(t, [T.cta + 1.2, T.cta + 2.0], [0, 1], { ...clamp, easing: IN_OUT }), width: W }}>
          <Img src={staticFile('img/pdf1.png')} style={{ width: W, height: H, display: 'block' }} />
          <Img src={staticFile('img/pdf3.png')} style={{ width: W, height: H, display: 'block' }} />
        </div>
      </div>
      {isClip && arrow > 0 && (
        <div style={{ position: 'absolute', left: '50%', top: 1244 + (1 - arrow) * 14, transform: 'translateX(-50%)', opacity: arrow, padding: '13px 26px', borderRadius: 999, backgroundColor: INK, border: `2px solid ${BUTTER}`, fontFamily: KO, fontSize: 31, fontWeight: 800, letterSpacing: '-0.03em', color: BUTTER, whiteSpace: 'nowrap', boxShadow: '0 10px 26px rgba(10,10,10,0.35)', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v14m0 0l-6-6m6 6l6-6" stroke={BUTTER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>아래 블로그 버튼에서 바로 보기</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** SYNK SHIFT 네이버 클립 전용 고정 엔딩(2.2초) — Ending.tsx 원천을 건드리지 않고 같은 A 틀로 닫는다. */
const ClipEnd: React.FC<{ voice?: boolean }> = ({ voice = true }) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 6], [0, 1], clamp);
  const rise = (from: number) => {
    const p = interpolate(frame, [from, from + 9], [0, 1], { ...clamp, easing: OUT });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <ShiftTag />
      <div style={{ position: 'absolute', left: 84, top: 760, fontFamily: KO, fontSize: 96, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color: WHITE, whiteSpace: 'nowrap', ...rise(0) }}>
        AI 실전 활용은,
      </div>
      <div style={{ position: 'absolute', left: 84, top: 884, fontFamily: KO, fontSize: 112, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color: WHITE, whiteSpace: 'nowrap', ...rise(5) }}>
        <span style={{ color: BUTTER }}>SYNK SHIFT</span>에서
      </div>
      {voice && (
        <Sequence from={2} layout="none" name="엔딩 말 SHIFT">
          <Audio src={staticFile('vo/END_SHIFT.wav')} volume={MASTER} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const isClip = ending === 'clip';
  const len = isClip ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) =>
    v.id === 'P2' && isClip ? { ...v, id: 'P2CLIP' } : v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v,
  );
  const sfx = [...SFX, ...SFX_END[ending]];
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>{el}</Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [BGM.from, BGM.from + 0.35], [0, 1], clamp);
    const duck = interpolate(s, [T.again - 0.2, T.again, T.cta - 0.1, T.cta + 0.2], [1, BGM.duck / BGM.vol, BGM.duck / BGM.vol, 1], clamp);
    const tail = interpolate(s, [end - 0.3, end + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * duck * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.o1, '결과 먼저 · 녹음 카드', <Hook clip={isClip} />)}
      {seq(T.o1, T.cmp, '반전 · 굳은 몽글이', <Freeze clip={isClip} />)}
      {seq(T.cmp, T.tool, '왜 그런가 · 두 줄', <Compare />)}
      {seq(T.tool, T.use, '한 문장 · 도구 첫 화면', <Tool />)}
      {seq(T.use, T.num, '쓰는 법 · 실제 녹화', <Use />)}
      {seq(T.num, T.trap, '숫자 · 400분의 1', <Num />)}
      {seq(T.trap, T.fix, '함정 · 사람 목소리', <Trap clip={isClip} />)}
      {seq(T.fix, T.joy, '고치는 법 · 자르기', <Fix />)}
      {seq(T.joy, T.again, '기쁨 · 몽글이', <Joy clip={isClip} />)}
      {seq(T.again, T.cta, '전후 다시', <Again clip={isClip} />)}
      {isClip ? (
        <>
          <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta)} name="자료 안내">
            <Cta ending={ending} />
          </Sequence>
          <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
            <ClipEnd voice={voice} />
          </Sequence>
        </>
      ) : (
        <>
          <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
            <Ending channel="yuhobuilds" voice={voice} />
          </Sequence>
          {/* 엔딩 첫 장이 빈 검정이라(Y100 이해 시험 「화면이 빈다」) 자료 칸을 그 위에 0.2초 더 두고 넘긴다 */}
          <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
            <Cta ending={ending} />
          </Sequence>
        </>
      )}

      {/* 녹음 소리(넣은 녹음 → 도구가 낸 소리, 시안/전후소리.py) */}
      <Sequence from={0} durationInFrames={F(4.2)} name="녹음 · 첫머리">
        <Audio src={staticFile('aud/hook.wav')} volume={MASTER} />
      </Sequence>
      <Sequence from={F(T.again)} durationInFrames={F(2.0)} name="녹음 · 전후 다시">
        <Audio src={staticFile('aud/again.wav')} volume={MASTER} />
      </Sequence>
      {bgm && (
        <Sequence from={F(BGM.from)} name="배경음">
          <Audio src={staticFile(BGM.file)} volume={(f: number) => bgmVol(f + F(BGM.from))} />
        </Sequence>
      )}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {voice &&
        sfx.map((x, i) => (
          <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
            <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};

/** 핵심 장면만(장면 심사용) — 시끄러운 녹음이 깨끗해지고 → 옆자리 통화만 또렷, 몽글이가 굳는다(소리째). */
export const SCENE_LEN = T.cmp;
export const Scene: React.FC<{ title?: boolean }> = ({ title = false }) => (
  <AbsoluteFill style={{ backgroundColor: INK }}>
    <Sequence from={0} durationInFrames={F(T.o1)} name="결과 먼저"><Hook bare={!title} /></Sequence>
    <Sequence from={F(T.o1)} name="반전"><Freeze bare={!title} /></Sequence>
    <Sequence from={0} name="녹음"><Audio src={staticFile('aud/hook.wav')} volume={MASTER} /></Sequence>
    {SFX.filter((x) => x.at < T.cmp).map((x, i) => (
      <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
        <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
