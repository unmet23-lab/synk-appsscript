// synkbrief B89 「아이 그림 한 장 — '선과 색은 그대로, 동화책 그림처럼'」 본편 — 수요 장부 synkbrief 6(아이 그림을 간직할 그림으로, 한 사람의 한 가지 일).
// 12-04 개편 축 ① 1초 시각 전후: 0프레임부터 냉장고 크레용 그림 사진이 가운데 선이 밀려 가며 동화책 그림으로 바뀐다(소리 없이도 읽힌다).
// 결(장부 머리말 「화면 결」): 실제 화면 · 받은 그림(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(말풍선 · 입력 칸은 제미나이 화면의 것). 짚는 곳은 다가가서 보인다.
// 화면은 모두 2026-12-06 제미나이 웹에 실제로 보내고 받은 실험 K01~K04다(scripts는 git 밖 ~/ego/synkbrief-kiddraw-20261206). 크레용 그림 사진은 GPT 그림 예시.
// 본보기: synkbrief_쿠키사진_20261204(B82)의 판 · 큰 글 · 입력 칸 · 전후 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import sizes from './sizes.json';
import { S, VO, TAGS, LINES, SOUNDS, BGM, FPS, TOTAL, CTA_FROM, END_FROM, SCENE, SCENE_DUR } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1);
const sec = (s: number) => Math.round(s * FPS);
const SZ = sizes as unknown as Record<string, [number, number]>;
const BG = 'rgb(12,12,12)';
const SHADE = '10,10,10';
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const TEXT_TOP = 332;
const TAG_TOP = 286;
const MASTER = 0.8;
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
// 위 그늘 — 위 작은 줄(286px)과 큰 글 두 줄(332~560) 뒤는 거의 검게
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.94) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
// dense — 그림 제목(크레용 「우리 아빠」)이 큰 글 뒤에 오는 칸은 90% 그늘 너머로 글씨가 희미하게 비쳐 큰 글과 겹쳐 읽혔다(올리기 전 검사 r6 「왼쪽 끝 34px」) — 큰 글 뒤를 거의 불투명하게
const TOP_DENSE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.99) 0px, rgba(${SHADE},0.985) 560px, rgba(${SHADE},0.6) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number; dense?: boolean }> = ({ h = 860, dense = false }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: dense ? TOP_DENSE(h) : TOP_SHADE(h), zIndex: 3 }} />;

// ── 그림(1080 × 1620 — 보낸 냉장고 그림 사진 · 받은 그림 넷이 같은 크기) — 그림 점 (px, py)를 화면 (sx, sy)에 배율 k로 ──
const PW = 1080;
const PH = 1620;
const PTOP = 1920 - PH; // 300 — 그림 아랫변이 화면 아랫변
type View = { k: number; px: number; py: number; sx: number; sy: number };
const FULL: View = { k: 1, px: 540, py: PH / 2, sx: 540, sy: PTOP + PH / 2 };
// 첫 컷 검사 v1 「위 그늘이 종이 윗부분 · 「우리 아빠」 손글씨 · 자석을 덮어 냉장고에 붙은 그림인지 못 알아본다」 — 그림 한 장을 보이는 칸은
// 150px 내려 손글씨가 큰 글 아래(약 700px)에 오게 한다(아래 150px — 잔디 끝 — 는 화면 밖)
const LOW: View = { ...FULL, sy: FULL.sy + 150 };
const HOOK: View = { k: 1.3, px: 520, py: 960, sx: 540, sy: 1420 };
const PhotoAt: React.FC<{ n: string; v: View; opacity?: number; clip?: string }> = ({ n, v, opacity = 1, clip }) => (
  <Img src={img(n)} style={{ position: 'absolute', left: v.sx - v.px * v.k, top: v.sy - v.py * v.k, width: PW * v.k, height: PH * v.k, opacity, clipPath: clip }} />
);
const drifted = (v: View, f: number, d = 0.02): View => ({ ...v, k: v.k * (1 + (f / FPS) * d) });
// 그림 윗변이 화면 안(위 그늘 속)에 오면 곧은 줄로 비친다 — 윗변을 바탕색에서 부드럽게 풀어 준다(B82 12-05 작은 흠)
const PhotoEdge: React.FC<{ v: View }> = ({ v }) => {
  const top = v.sy - v.py * v.k;
  if (top <= 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: top - 2, width: 1080, height: 160, background: `linear-gradient(to bottom, ${BG} 0px, rgba(12,12,12,0) 160px)`, zIndex: 2 }} />;
};

// 받은 그림 한 장, 천천히 다가간다
const Still: React.FC<{ n: string; v?: View; drift?: number; pop?: boolean }> = ({ n, v = FULL, drift = 0.02, pop = true }) => {
  const f = useCurrentFrame();
  const z = pop ? interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT }) : 1;
  const dv = drifted({ ...v, k: v.k * z }, f, drift);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={n} v={dv} />
      <PhotoEdge v={dv} />
      <TopShade />
    </AbsoluteFill>
  );
};

// 전후 — 같은 입력 · 같은 크기 · 같은 자리. 가운데 선이 왼쪽에서 오른쪽으로 밀려 가며 받은 그림이 드러난다
const Sweep: React.FC<{ from: number; a: number; b: number; before?: string; after: string; drift?: number; p0?: number; view?: View }> = ({ from, a, b, before = 'before', after, drift = 0.03, p0 = 0, view = LOW }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = p0 + (1 - p0) * interpolate(t, [a, b], [0, 1], { ...clamp, easing: EASE_IO });
  const xLine = Math.round(1080 * p);
  const v = drifted(view, f, drift);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={before} v={v} />
      {/* 잘라내기는 그림 상자 기준이라 배율이 1이 아니면 화면 선과 어긋난다 — 상자 왼쪽 끝을 빼서 화면의 선 자리에 맞춘다 */}
      <PhotoAt n={after} v={v} clip={`inset(0 ${Math.max(0, PW * v.k - (xLine - (v.sx - v.px * v.k)))}px 0 0)`} />
      <PhotoEdge v={v} />
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 3, top: PTOP + 150, width: 6, height: PH - 150, background: 'rgba(255,255,255,0.92)' }} /> : null}
      <TopShade h={700} dense />
    </AbsoluteFill>
  );
};

// 냉장고 그림을 찍는 장면(시작 그림 1080 × 1920 — 휴대폰이 큰 글 아래에 오게 360px 내린다). 「찍어서」에 휴대폰 화면이 한 번 하얗게
// Omni 판(o1 · o2)은 12-06 04:02 Flow 두 계정 「비정상적인 활동」으로 굽지 못했다 — 받으면 이 칸을 그 판으로 바꾼다
const SHOOT_DOWN = 360;
const Shoot: React.FC<{ from: number; shot: number }> = ({ from, shot }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 1 + (f / FPS) * 0.025;
  const flash = interpolate(t, [shot - 0.01, shot + 0.03, shot + 0.2], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: SHOOT_DOWN, width: 1080, height: 1920, transform: `scale(${k})`, transformOrigin: '540px 900px' }}>
        <Img src={staticFile('img/shoot.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
        {/* 휴대폰 화면 자리(시작 그림 x 488~677 · y 166~516) */}
        <div style={{ position: 'absolute', left: 490, top: 168, width: 186, height: 346, borderRadius: 10, background: '#fff', opacity: flash * 0.92 }} />
      </div>
      <TopShade h={680} />
    </AbsoluteFill>
  );
};

// ── 판(실제 화면) — 위는 큰 글, 아래로 실제 화면 ──
const Pic: React.FC<{ n: string; k: number; x?: number; y: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ n, k, x, y, style, children }) => {
  const [w, h] = SZ[n];
  return (
    <div style={{ position: 'absolute', left: x ?? (1080 - w * k) / 2, top: y, width: w * k, height: h * k, ...style }}>
      <Img src={img(n)} style={{ position: 'absolute', left: 0, top: 0, width: w * k, height: h * k, display: 'block' }} />
      {children}
    </div>
  );
};
const TAP_LEAD = 0.25;
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const p = interpolate(t, [at - TAP_LEAD, at, at + 0.5], [0, 0.35, 1], clamp);
  if (p <= 0 || p >= 1) return null;
  const r = 62 + 50 * p;
  const a = p < 0.35 ? p / 0.35 : (1 - p) / 0.65;
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.5 * a})` }} />; // 고리 무늬 없는 꽉 찬 빛(11-20)
};
const Hover: React.FC<{ t: number; from: number; tap: number; x: number; y: number }> = ({ t, from, tap, x, y }) => {
  if (t >= tap + 0.08) return null;
  const a = interpolate(t, [from, from + 0.3], [0, 1], clamp);
  const breath = 0.5 + 0.5 * Math.sin((t - from) * Math.PI * 2 * 0.9);
  const press = interpolate(t, [tap - 0.22, tap], [0, 1], { ...clamp, easing: EASE_OUT });
  const r = (58 + 8 * breath) * (1 - 0.08 * press);
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${(0.1 + 0.32 * press + 0.12 * Math.min(1, 0.45 + 0.3 * breath + 0.4 * press)) * a})` }} />;
};
// 입력 칸(사진 + 쓴 한 줄) — 보낸 사진을 뒤에 흐리게 깔고 가운데에. 카드만 잘라 둥근 모서리로(제미나이 파란 바탕이 귀퉁이에 남지 않게)
const Compose: React.FC<{ n: string; from: number; tap: number; under: string }> = ({ n, from, tap, under }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 1.0;
  const [w] = SZ[n];
  const send = SZ[`_send_${n}`];
  const y = 760 + interpolate(f, [0, 8], [18, 0], { ...clamp, easing: EASE_OUT }) - (f / FPS) * 6;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={under} v={drifted(FULL, f, 0.01)} opacity={0.35} />
      <TopShade h={700} />
      <Pic n={n} k={k} x={(1080 - w * k) / 2} y={y} style={{ zIndex: 4, borderRadius: 80, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,0.55)' }}>
        <Hover t={t} from={from} tap={tap} x={send[0] * k} y={send[1] * k} />
        <Tap t={t} at={tap + 0.12} x={send[0] * k} y={send[1] * k} />
      </Pic>
    </AbsoluteFill>
  );
};
// 받은 대화(실제 화면) — 휴대폰 화면을 0.95배로, 천천히 올라간다
const Chat: React.FC<{ n: string; y0?: number; rise?: number }> = ({ n, y0 = 300, rise = 16 }) => {
  const f = useCurrentFrame();
  const k = 0.95;
  const y = y0 + interpolate(f, [0, 8], [22, 0], { ...clamp, easing: EASE_OUT }) - (f / FPS) * rise;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Pic n={n} k={k} y={y} />
      <TopShade h={640} />
    </AbsoluteFill>
  );
};

// 그림 한 곳을 창 하나에 — 그림 점 (cx, cy)가 창 가운데에 오게 배율 k로(창마다 같은 배율 · 같은 자리)
type Win = { n: string; cx: number; cy: number };
const Pane: React.FC<{ w: Win; left: number; top: number; width: number; height: number; k: number; opacity?: number }> = ({ w, left, top, width, height, k, opacity = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height, overflow: 'hidden', borderRadius: 22, opacity }}>
    <Img src={img(w.n)} style={{ position: 'absolute', left: width / 2 - w.cx * k, top: height / 2 - w.cy * k, width: PW * k, height: PH * k }} />
  </div>
);
// 셔츠 견줌 — 위 보낸 그림, 아래 받은 그림(같은 배율). 아래 판이 0.25초 늦게 올라온다
const TORSO: Record<string, Win> = {
  before: { n: 'before', cx: 345, cy: 990 },
  k01: { n: 'k01', cx: 405, cy: 985 },
  k02: { n: 'k02', cx: 430, cy: 1000 },
  k03: { n: 'k03', cx: 440, cy: 1000 },
  k04: { n: 'k04', cx: 430, cy: 1000 },
};
const Compare: React.FC<{ from: number; after: string; k?: number; low?: number }> = ({ from, after, k = 1.85, low = 0.25 }) => {
  const f = useCurrentFrame();
  const kk = k * (1 + (f / FPS) * 0.02);
  const p = interpolate(f, [sec(low), sec(low) + 8], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Pane w={TORSO.before} left={24} top={620} width={1032} height={620} k={kk} />
      <div style={{ transform: `translateY(${(1 - p) * 40}px)`, opacity: p }}>
        <Pane w={TORSO[after]} left={24} top={1262} width={1032} height={620} k={kk} />
      </div>
      <TopShade h={620} />
    </AbsoluteFill>
  );
};

// 머리카락 — 보낸 그림의 세 가닥으로 다가간다
// r1 — 머리 넷 창 위쪽에 그림 제목(「우리 아빠」) 글씨 조각이 비쳤다. 창 가운데를 70px 내려 제목을 창 밖으로
const HEAD: Record<string, Win> = {
  before: { n: 'before', cx: 410, cy: 545 },
  k01: { n: 'k01', cx: 450, cy: 545 },
  k02: { n: 'k02', cx: 470, cy: 545 },
  k03: { n: 'k03', cx: 470, cy: 545 },
  k04: { n: 'k04', cx: 460, cy: 555 },
};
// 이해 시험 r1 sonnet · GPT 「머리카락 대목이 왜 나오는지 · 장점인지 농담인지 애매」 — 「멜빵바지는 입혀도」에 그대로 없이 받은 그림(K02)의 멜빵바지 몸을 보이고,
// 「아빠」에 같은 그림의 머리카락을 짚는다(옷은 바꿨는데 머리카락은 그대로라는 맞댐)
// r3 — 1.3배에서는 받은 그림의 「우리 아빠」 제목이 위 그늘에 반쯤 덮여 잘려 보였고, r4 — 머리카락으로 다가가면 제목이 다시 내려와 잘려 보였다.
// 1.9배 몸 구도에 머문 채(제목은 큰 글 뒤 짙은 그늘, 머리카락은 큰 글 바로 아래) 「아빠」에 머리카락 둘레만 밝게 남기고 그 밖을 부드럽게 누른다
const BODY: View = { k: 1.9, px: 450, py: 820, sx: 540, sy: 1450 };
const HAIR_AT = { px: 470, py: 415, r: 175 }; // 받은 그림(K02) 머리카락 세 가닥 자리
const HairOne: React.FC<{ from: number; push: number }> = ({ from, push }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const v = drifted(BODY, f, 0.02);
  const p = interpolate(t, [push, push + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });
  const cx = v.sx + (HAIR_AT.px - v.px) * v.k;
  const cy = v.sy + (HAIR_AT.py - v.py) * v.k;
  const r = HAIR_AT.r * v.k;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n="k02" v={v} />
      {/* 테두리 · 고리 없는 꽉 찬 어둠(유호님 11-20 고리 금지) */}
      {p > 0 ? <div style={{ position: 'absolute', inset: 0, opacity: p, background: `radial-gradient(circle at ${cx}px ${cy}px, rgba(10,10,10,0) 0px, rgba(10,10,10,0) ${r}px, rgba(10,10,10,0.42) ${r + 200}px, rgba(10,10,10,0.42) 100%)` }} /> : null}
      <TopShade h={640} dense />
    </AbsoluteFill>
  );
};
// 네 번 받은 그림의 머리 넷 — 같은 배율 · 같은 자리. 「딱 세 가닥」에 한 번 흔들린다
const HairGrid: React.FC<{ from: number; thud: number }> = ({ from, thud }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 1.55 * (1 + (f / FPS) * 0.02);
  const jolt = interpolate(t, [thud - 0.02, thud + 0.06, thud + 0.22], [0, 1, 0], clamp);
  const order = ['before', 'k02', 'k04', 'k03']; // 보낸 그림(곧은 세 줄)과 받은 그림 셋 — 그대로 없이 둘 · 그대로 붙여 하나
  const W = 510;
  const H = 610;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${jolt * 7}px)` }}>
      {order.map((n, i) => {
        const p = interpolate(f, [i * 2, i * 2 + 7], [0, 1], { ...clamp, easing: EASE_OUT });
        return <Pane key={n} w={HEAD[n]} left={24 + (i % 2) * (W + 12)} top={660 + Math.floor(i / 2) * (H + 12)} width={W} height={H} k={k} opacity={p} />;
      })}
      <TopShade h={640} />
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「영상 아래 설명」으로 안내한다
const CTA_PROMPT = ['“이 그림을 동화책 그림처럼 다시 그려 줘.', '선과 색, 얼굴 모양은 그대로.”'];
const CtaPart: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: 84, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  const enter = interpolate(f, [0, 6], [0, 1], clamp);
  // r8 — 486px 두 장은 오른쪽 그림이 플랫폼 단추 자리(920px 오른쪽)까지 갔다(올리기 전 검사). 두 장을 84~920px 안(410px씩)에 두고,
  // 하늘 · 잔디를 덜어 인물 쪽으로 1.25배 당겨 담아 작아 보이지 않게 한다(이해 시험 r1 「끝 두 그림이 작다」)
  const TW = 410;
  const TH = 615;
  const ZK = 1.3;
  const CUT_TOP = 335; // 그림 점 y — 제목(「우리 아빠」, ~330)은 창 위로 덜고 머리카락(380~)부터 보이게
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <p style={{ position: 'absolute', left: 84, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>따라 하는 AI</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.02})`, transformOrigin: '84px 600px' }}>
        <div style={line(420, 80, rise(2))}>냉장고 그림 찍기 전에,</div>
        <div style={line(420 + 92, 80, rise(8))}><span style={{ color: BUTTER }}>아래 설명의 한 줄</span>부터</div>
        <div style={line(420 + 184, 80, rise(14))}>저장해 두세요</div>
        <div style={{ ...line(760, 42, rise(18)), fontWeight: 700, lineHeight: 1.34, opacity: 0.95 * (rise(18).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
      </div>
      {/* 끝까지 전후 두 장(같은 크기) — 앞의 비교 장면이 글 카드 뒤로 사라지지 않게. r8 — 커지는 글 묶음 밖에 두어 920px 안에 머물게, 그림 제목은 위로 덜어 내고 머리카락부터 보이게 */}
      <div style={{ position: 'absolute', left: 84, top: 930, width: TW * 2 + 16, height: TH, ...rise(4) }}>
        {['before', 'k03'].map((n, i) => (
          <div key={n} style={{ position: 'absolute', left: i * (TW + 16), top: 0, width: TW, height: TH, overflow: 'hidden', borderRadius: 18 }}>
            <Img src={img(n)} style={{ position: 'absolute', width: TW * ZK, height: (TW * ZK * PH) / PW, left: -(TW * ZK - TW) / 2, top: -CUT_TOP * ((TW * ZK) / PW) }} />
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

// 줄 안의 [ ] = 버터 글자
const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));

// 큰 글자가 곧 말 — 첫 줄은 구성 첫 프레임부터 서 있고, 다음 줄부터 28px 올라오며 뜬다
const BigBlock: React.FC<{ lines: string[]; at: number[]; size: number; from: number }> = ({ lines, at, size, from }) => {
  const f = useCurrentFrame();
  const first = sec(from);
  return (
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: size, letterSpacing: '-0.045em', lineHeight: size >= 104 ? 1.1 : 1.16, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)', zIndex: 5 }}>
      {lines.map((s, k) => {
        const a = sec(at[k]);
        const p = a <= first ? 1 : interpolate(f, [a - 2, a + 4], [0, 1], { ...clamp, easing: EASE_OUT });
        return <div key={k} style={{ opacity: p, transform: `translateY(${(1 - p) * 28}px)` }}>{rich(s)}</div>;
      })}
    </div>
  );
};
const Big: React.FC = () => {
  const f = useCurrentFrame();
  const l = LINES.find((x) => f >= sec(x.from) && f < sec(x.to));
  return l ? <BigBlock lines={l.lines} at={l.at} size={l.size} from={l.from} /> : null;
};

const TagLine: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 5px rgba(0,0,0,0.6)', zIndex: 5 }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);
const Tag: React.FC = () => {
  const f = useCurrentFrame();
  const g = TAGS.find((x) => f >= sec(x.from) && f < sec(x.to));
  return g ? <TagLine b={g.b} i={g.i} /> : null;
};

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, BGM.t.map(sec), BGM.v, clamp) * MASTER} />
    {VO.map((o, i) => (
      <Sequence key={i} from={sec(o.t)}>
        <Audio src={staticFile(`vo/${o.id}.wav`)} volume={MASTER} />
      </Sequence>
    ))}
    {SOUNDS.map((s, i) => (
      <Sequence key={`s${i}`} from={Math.max(0, sec(s.t))} durationInFrames={45}><Audio src={staticFile(s.src)} volume={s.vol * MASTER} /></Sequence>
    ))}
  </>
);

const Seq: React.FC<{ a: number; b: number; children: React.ReactNode }> = ({ a, b, children }) => (
  <Sequence from={sec(a)} durationInFrames={sec(b) - sec(a)}>{children}</Sequence>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    {/* 훅 — 장면 심사 v2 「원본이 반듯해 바뀐 뒤와 차이가 작다」 — 「동화책처럼」만 보내 받은 그림(K02: 막대 팔 · 단추 셔츠가 진짜 팔 · 멜빵바지)으로 연다. 9초 반전에서 그 멜빵바지를 짚는다 */}
    {/* 올리기 전 검사 r5 「무대가 지난 편(쿠키사진)과 같다 — 첫 장면 0.106」 — 첫 프레임부터 왼쪽 65%가 동화책 그림인 판으로 열고(r8 — 짙은 그늘 뒤 0.116으로 다시 걸려 50% → 65%)(소리 없이 0초에 전후가 읽힌다),
        1.12배로 당겨 인물 색이 화면을 더 채운다. 손글씨 「우리 아빠」는 큰 글 아래(약 610px)에 남는다 */}
    <Seq a={S.a} b={S.b}><Sweep from={S.a} a={S.aSweep[0]} b={S.aSweep[1]} after="k02" p0={0.65} view={HOOK} /></Seq>
    <Seq a={S.b} b={S.c}><Shoot from={S.b} shot={S.bShot} /></Seq>
    <Seq a={S.c} b={S.d}><Compose n="compose_plain" from={S.c} tap={S.cTap} under="before" /></Seq>
    {/* r1 — 받은 그림이 화면 아래로 잘려 멜빵바지가 반만 보였다. 대화를 올려 받은 그림 윗변이 큰 글 바로 아래(약 600px)에 오게 */}
    <Seq a={S.d} b={S.e}><Chat n="chat_plain" y0={-60} rise={18} /></Seq>
    {/* 반전(원본 뼈대 9.6초 자리) — 위 보낸 그림의 단추 셔츠, 아래 받은 그림의 멜빵바지 */}
    <Seq a={S.e} b={S.f}><Compare from={S.e} after="k02" low={S.eLow} /></Seq>
    <Seq a={S.f} b={S.g}><Compose n="compose_keep" from={S.f} tap={S.fTap} under="before" /></Seq>
    <Seq a={S.g} b={S.h}><Compare from={S.g} after="k03" low={S.gLow} /></Seq>
    <Seq a={S.h} b={S.i}><Still n="k03" v={LOW} drift={0.025} /></Seq>
    {/* 웃음 한 장면 — 보낸 그림의 머리카락 세 가닥 → 네 번 받은 그림의 머리 넷 */}
    <Seq a={S.i} b={S.i2}><HairOne from={S.i} push={S.iPush} /></Seq>
    <Seq a={S.i2} b={S.j}><HairGrid from={S.i2} thud={S.iThud} /></Seq>
    {/* 끝 — 이 편에서 가장 센 결과(전후)를 다시 */}
    <Seq a={S.j} b={S.k}><Sweep from={S.j} a={S.jSweep[0]} b={S.jSweep[1]} after="k03" drift={0.02} /></Seq>
    {/* 올리기 전 검사 r5 「22.58초 컷 경계가 앞 컷과 같은 그림 — 배율 1.081」 — 전후가 끝난 배율(LOW에서 1.95초 × 0.02 = 1.039배) 그대로 이어서 천천히 다가간다(배율이 튀지 않게) */}
    <Seq a={S.k} b={CTA_FROM}><Still n="k03" v={{ ...LOW, k: 1 + (S.k - S.j) * 0.02 }} drift={0.06} pop={false} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5.2초): 냉장고 크레용 그림 → 가운데 선이 밀려 가며 「동화책처럼」만 보내 받은 그림(K02) → 위 단추 셔츠 · 아래 멜빵바지 → 쿵 · 큰 글
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const c = interpolate(t, [SCENE.cmp, SCENE.cmp + 0.2], [0, 1], clamp);
  const r = inAt(t, SCENE.thud, 0.3);
  const jolt = interpolate(t, [SCENE.thud - 0.02, SCENE.thud + 0.06, SCENE.thud + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${jolt * 7}px)` }}>
      <Sequence durationInFrames={sec(SCENE.cmp + 0.2)}>
        <Sweep from={0} a={SCENE.sweep[0]} b={SCENE.sweep[1]} after="k02" />
      </Sequence>
      <Sequence from={sec(SCENE.cmp)}>
        <AbsoluteFill style={{ opacity: c }}><Compare from={SCENE.cmp} after="k02" /></AbsoluteFill>
      </Sequence>
      <TagLine b={t < SCENE.cmp ? 'Gemini' : '셔츠'} i={t < SCENE.cmp ? '크레용 그림 사진 한 장으로' : '위 보낸 그림 · 아래 받은 그림'} />
      <AbsoluteFill style={{ opacity: 1 - c, zIndex: 6 }}><BigBlock lines={['아이 그림 한 장', '[동화책 그림으로]']} at={[0, 0]} size={108} from={0} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: c, zIndex: 6 }}><BigBlock lines={['아빠 단추 셔츠가']} at={[0]} size={100} from={0} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: r, transform: `translateY(${(1 - r) * 28}px)`, zIndex: 6 }}><div style={{ position: 'absolute', left: X, top: TEXT_TOP + 116, fontFamily: KO, fontWeight: 800, fontSize: 100, letterSpacing: '-0.045em', color: '#fff', whiteSpace: 'nowrap' }}>{rich('[멜빵바지가] 됐다')}</div></AbsoluteFill>
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.1, 0.15, 0.15, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.sweep[0] - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.thud - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 동화책 그림
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <PhotoAt n="k03" v={LOW} />
    <PhotoEdge v={LOW} />
    <TopShade h={700} />
    <TagLine b="Gemini" i="크레용 그림 사진 한 장으로" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>아이 그림 한 장,</div>
      <div><span style={{ color: BUTTER }}>동화책 그림으로</span></div>
    </div>
  </AbsoluteFill>
);
