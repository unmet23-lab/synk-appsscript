// synkbrief B82 「집에서 구운 쿠키, 사진 한 장을 판매 사진으로」 본편 — 수요 장부 synkbrief 2(사진 한 장을 고쳐 쓰기, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면 · 받은 그림(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(말풍선 · 입력 칸은 제미나이 화면의 것). 짚는 곳은 다가가서 보인다.
// 화면은 모두 2026-12-04 제미나이 웹에 실제로 보내고 받은 실험 G01 · G01b다(scripts는 git 밖 ~/ego/synkbrief-cookie-20261204). 식탁 사진은 GPT 그림 예시,
// 찍는 장면은 그 사진에서 구운 Omni 판이다. 본보기: synkbrief_목도리색_20261201(B80)의 판 · 큰 글 · 누름 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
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
const TopShade: React.FC<{ h?: number }> = ({ h = 860 }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: TOP_SHADE(h), zIndex: 3 }} />;

// ── 사진(1080 × 1621 — 보낸 식탁 사진 · 받은 그림 둘이 같은 크기) — 그림 점 (px, py)를 화면 (sx, sy)에 배율 k로 ──
const PW = 1080;
const PH = 1621;
const PTOP = 1920 - PH; // 299 — 사진 아랫변이 화면 아랫변
type View = { k: number; px: number; py: number; sx: number; sy: number };
const FULL: View = { k: 1, px: 540, py: PH / 2, sx: 540, sy: PTOP + PH / 2 };
const mix = (a: View, b: View, e: number): View => ({ k: a.k + (b.k - a.k) * e, px: a.px + (b.px - a.px) * e, py: a.py + (b.py - a.py) * e, sx: a.sx + (b.sx - a.sx) * e, sy: a.sy + (b.sy - a.sy) * e });
const PhotoAt: React.FC<{ n: string; v: View; opacity?: number; clip?: string }> = ({ n, v, opacity = 1, clip }) => (
  <Img src={img(n)} style={{ position: 'absolute', left: v.sx - v.px * v.k, top: v.sy - v.py * v.k, width: PW * v.k, height: PH * v.k, opacity, clipPath: clip }} />
);
const drifted = (v: View, f: number, d = 0.02): View => ({ ...v, k: v.k * (1 + (f / FPS) * d) });
// 12-05 최종 확인 미흡 「먹던 쿠키가 든 사진을 파는 거랑 똑같다고 말함」 — 판매 사진은 먹던 쿠키(셋째 줄 오른쪽)가 화면 밖인 위 두 줄로 잡는다.
// 셋째 줄 쿠키 윗변(그림 985px)이 화면 아랫변(1925px) 밖에 오게. 다가가기(drift)는 키우기만 하니 끝까지 밖이다.
const TOP2: View = { k: 1.36, px: 540, py: 660, sx: 540, sy: 1925 - (985 - 660) * 1.36 }; // 윗변 585px — 큰 글 바로 아래부터 그림
const NEAR2: View = { k: 1.5, px: 540, py: 660, sx: 540, sy: 1925 - (985 - 660) * 1.5 };
// 그림 윗변이 화면 안(위 그늘 속)에 오면 곧은 줄로 비친다(12-05 최종 확인 작은 흠) — 윗변을 바탕색에서 부드럽게 풀어 준다
const PhotoEdge: React.FC<{ v: View }> = ({ v }) => {
  const top = v.sy - v.py * v.k;
  if (top <= 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: top - 2, width: 1080, height: 160, background: `linear-gradient(to bottom, ${BG} 0px, rgba(12,12,12,0) 160px)`, zIndex: 2 }} />;
};

// 훅 · 끝 — 받은 판매 사진 한 장, 천천히 다가간다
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

// 찍는 장면(Omni o1, 720×1280 → 1.5배) — 0.5초부터(올리기 전 검사 r1 「첫머리굳음」 — 0.3초는 아직 멈춘 손이었다): 셔터를 누르고(0.7초 자리) 휴대폰을 치운다
// r1 첫 렌더 — 판 위쪽의 손 · 휴대폰이 위 그늘에 묻혀 찍는 모습이 안 보였다. 판을 300px 내리고 그늘을 큰 글 아래(620px)에서 끝낸다
const SHOOT_DOWN = 300;
const Shoot: React.FC = () => (
  <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
    <OffthreadVideo src={staticFile('vid/o1.mp4')} startFrom={sec(0.5)} muted style={{ position: 'absolute', left: 0, top: SHOOT_DOWN, width: 1080, height: 1920 }} />
    <TopShade h={640} />
  </AbsoluteFill>
);

// 쿠키 판을 크게 — 받은 그림과 보낸 사진을 같은 자리에서 번갈아(번갈아 뜨는 동안 무늬가 그대로인 것이 보인다)
const GRID: View = { k: 1.13, px: 538, py: 820, sx: 540, sy: 1190 };
const Blink: React.FC<{ from: number; swap: number[] }> = ({ from, swap }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  // 보낸 사진(밤 식탁)이 보이는 구간: swap[0]~swap[1], swap[2]~swap[3]
  const on = (a: number, b: number) => Math.min(interpolate(t, [a, a + 0.08], [0, 1], clamp), interpolate(t, [b, b + 0.08], [1, 0], clamp));
  const ob = Math.max(on(swap[0], swap[1]), on(swap[2], swap[3]));
  const v = drifted(GRID, f, 0.015);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n="after_props" v={v} />
      <PhotoAt n="before" v={v} opacity={ob} />
      <TopShade />
    </AbsoluteFill>
  );
};

// 끝 — 「배경만 바꾼」 박에 받은 그림 위쪽(흰 대리석 · 창가 빛)을 크게(1.45배), 그 위 큰 글 아래에 대리석이 보이게
const BACKDROP: View = { k: 1.85, px: 560, py: 250, sx: 540, sy: 980 }; // 12-05 검사 「22.58초 앞 컷과 같은 그림(배율 0.997)」 — 전후 칸 끝(위 두 줄 1.5배)과 떼려고 대리석 · 창가 빛 쪽으로 더 다가간다(셋째 줄은 화면 밖)
// 끝 — 「연출」 박에 쿠키 판 가운데로 다가간 구도(1.28배)
const NEARPLATE: View = NEAR2; // 12-05 — 먹던 쿠키가 화면 밖인 위 두 줄로 다가간다(옛 판은 셋째 줄까지 보여 먹던 쿠키가 남았다)
// 받은 그림 위쪽 — 거품기 · 먹던 커피가 그대로(r1 — 그림 윗변이 831px라 큰 글 아래가 검게 비어 떠 보였다. 윗변을 600px에)
const TOPZOOM: View = { k: 1.75, px: 650, py: 165, sx: 520, sy: 600 + 165 * 1.75 };
// 반전 — 물건이 사라진 받은 그림 → 한 입 먹은 쿠키로 다가가 「쿠키라서」에 한 번 흔들린다
// 장면 심사 v1 「2.5초부터 오른쪽에 검은 세로 띠」 — 그림 오른쪽 끝이 983px였다. 오른쪽 끝이 화면 밖(1093px)에 오게 sx를 670으로
const BITE: View = { k: 2.35, px: 900, py: 1150, sx: 670, sy: 1160 };
const Twist: React.FC<{ from: number; push: number; bite: number; clear?: number; spot?: number }> = ({ from, push, bite, clear, spot }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const e = interpolate(t, [push, push + 0.45], [0, 1], { ...clamp, easing: EASE_IO });
  const v = drifted(mix(FULL, BITE, e), f, 0.012);
  const jolt = interpolate(t, [bite - 0.02, bite + 0.06, bite + 0.22], [0, 1, 0], clamp);
  const oc = clear === undefined ? 1 : interpolate(t, [clear, clear + 0.35], [0, 1], clamp); // 물건이 있는 그림 위로 물건이 없는 그림이 녹아든다
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${jolt * 7}px)` }}>
      {clear !== undefined ? <PhotoAt n="after_props" v={v} /> : null}
      <PhotoAt n="after" v={v} opacity={oc} />
      {spot !== undefined ? <Spot t={t} at={spot} v={v} /> : null}
      <TopShade />
    </AbsoluteFill>
  );
};

// 한 입 쿠키 둘레만 밝게 — 그 밖을 부드럽게 누른다(테두리 · 고리 없는 꽉 찬 어둠, 유호님 11-20 고리 금지)
const Spot: React.FC<{ t: number; at: number; v: View }> = ({ t, at, v }) => {
  const p = interpolate(t, [at, at + 0.22], [0, 1], { ...clamp, easing: EASE_OUT });
  if (p <= 0) return null;
  const cx = v.sx + (900 - v.px) * v.k;
  const cy = v.sy + (1150 - v.py) * v.k;
  const r = 175 * v.k;
  return <div style={{ position: 'absolute', inset: 0, opacity: p, background: `radial-gradient(circle at ${cx}px ${cy}px, rgba(10,10,10,0) 0px, rgba(10,10,10,0) ${r}px, rgba(10,10,10,0.62) ${r + 140}px, rgba(10,10,10,0.62) 100%)` }} />;
};

// 전후 — 같은 입력 · 같은 크기 · 같은 자리. 가운데 선이 오른쪽에서 왼쪽으로 밀려 가며 받은 그림이 드러난다
const Sweep: React.FC<{ from: number; a: number; b: number }> = ({ from, a, b }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [a, b], [0, 1], { ...clamp, easing: EASE_IO });
  const xLine = Math.round(1080 * (1 - p));
  const v = drifted(TOP2, f, 0.035); // 12-05 검사 「멎음」 — 다가가기를 0.012 → 0.035 · — 먹던 쿠키가 화면 밖인 위 두 줄(「먹은 건 제 몫이고, 나머지는 …」)
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n="before" v={v} />
      {/* 12-05 최종 확인 작은 흠 「흰 세로선이 실제 경계보다 오른쪽 · 위 글 띠까지 뚫음」 — 잘라 내는 자리를 그림 자기 좌표(화면 x − 그림 왼끝)로 주고, 선은 그림 윗변부터만 */}
      <PhotoAt n="after" v={v} clip={`inset(0 0 0 ${Math.max(0, xLine - (v.sx - v.px * v.k))}px)`} />
      <PhotoEdge v={v} />
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 3, top: Math.max(0, v.sy - v.py * v.k) + 120, width: 6, height: 1920, background: 'rgba(255,255,255,0.92)' }} /> : null}
      <TopShade />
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
// 입력 칸(사진 + 한 줄 · 또는 이어 보낸 한 줄) — 받은 그림을 뒤에 흐리게 깔고 가운데에
const Compose: React.FC<{ n: string; from: number; tap: number; send: [number, number]; under: string }> = ({ n, from, tap, send, under }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 1.0;
  const [w, h] = SZ[n];
  // r1 — 카드 둘레의 제미나이 파란 바탕이 네모로 남았다. 카드만 잘라(scripts cardcrop) 둥근 모서리로 놓는다. 짧은 카드(이어 보낸 한 줄)는 조금 아래에
  const y = (h < 400 ? 880 : 700) + interpolate(f, [0, 8], [18, 0], { ...clamp, easing: EASE_OUT }) - (f / FPS) * 6;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={under} v={drifted(FULL, f, 0.01)} opacity={0.35} />
      <TopShade h={700} />
      <Pic n={n} k={k} x={(1080 - w * k) / 2} y={y} style={{ zIndex: 4, borderRadius: 72, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,0.55)' }} /* 12-05 최종 확인 작은 흠 「네 귀퉁이에 파란 조각」 — 56 → 72 */>
        <Hover t={t} from={from} tap={tap} x={send[0] * k} y={send[1] * k} />
        <Tap t={t} at={tap + 0.12} x={send[0] * k} y={send[1] * k} />
      </Pic>
    </AbsoluteFill>
  );
};
// 받은 대화(실제 화면) — 휴대폰 화면을 0.8배로, 천천히 올라간다
// 이해 시험 r1 h · G 「9.8~11초 대화가 작고 어둡다」 · s 「17~17.7초 채팅이 작다」 — 0.8배에서 0.95배로, 받은 그림 윗변이 600px에 오게
const Chat: React.FC<{ n: string; y0?: number; rise?: number }> = ({ n, y0 = 333, rise = 14 }) => {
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
// 보낸 한 줄을 글 그대로 크게 — 보낸 식탁 사진을 아래로 내려 어둡게 깐다
const LineBig: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const lines = ['“[쿠키 모양은 그대로],', '흰 대리석 위', '창가 빛으로 바꿔 줘.”'];
  const p = inAt(t, from, 0.3);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {/* 12-05 최종 확인 작은 흠 「거품기와 커피가 원래 사진에 있었는지 헷갈린다」 — 보낸 사진 윗부분(거품기 · 먹던 커피 · 그릇)이 글 아래에 또렷이 보이게 내리고 덜 누른다 */}
      <PhotoAt n="before" v={drifted({ ...FULL, sy: FULL.sy + 500 }, f, 0.02)} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(12,12,12,1) 0px, rgba(12,12,12,1) 720px, rgba(10,10,10,0.3) 930px, rgba(10,10,10,0.3) 100%)' }} />
      <div style={{ position: 'absolute', left: 84, top: 430, fontFamily: KO, fontSize: 88, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.24, color: '#fff', whiteSpace: 'nowrap', opacity: p, transform: `translateY(${(1 - p) * 24}px)`, textShadow: '0 2px 18px rgba(0,0,0,0.5)' }}>
        {lines.map((l, i) => <div key={i} style={{ marginLeft: i === 0 ? '-0.2em' : undefined }}>{rich(l)}</div>)}
      </div>
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「영상 아래 설명」으로 안내한다
const CTA_PROMPT = ['“쿠키 개수와 무늬는 그대로 두고,', '쿠키 말고 다른 물건은 치워 줘.', '바닥은 흰 대리석, 빛은 창가 햇빛으로.”'];
const CtaPart: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: 84, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  const enter = interpolate(f, [0, 6], [0, 1], clamp);
  const TW = 440;
  const TH = Math.round((TW * PH) / PW);
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <p style={{ position: 'absolute', left: 84, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>따라 하는 AI</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.02})`, transformOrigin: '84px 600px' }}>
        <div style={line(470, 84, rise(2))}>두 번 보낸 걸 합친 글,</div>
        <div style={line(470 + 96, 84, rise(8))}><span style={{ color: BUTTER }}>영상 아래 설명에</span></div>
        <div style={line(470 + 192, 84, rise(14))}>남겨 뒀어요</div>
        <div style={{ ...line(810, 44, rise(18)), fontWeight: 700, lineHeight: 1.34, opacity: 0.95 * (rise(18).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
        {/* 끝까지 전후 두 장(같은 크기) — 앞의 비교 장면이 글 카드 뒤로 사라지지 않게 */}
        <div style={{ position: 'absolute', left: 84, top: 1010, width: TW * 2 + 32, height: TH, ...rise(4) }}>
          {['before', 'after'].map((n, i) => (
            <div key={n} style={{ position: 'absolute', left: i * (TW + 32), top: 0, width: TW, height: TH, overflow: 'hidden', borderRadius: 18 }}>
              <Img src={img(n)} style={{ width: TW, height: TH }} />
            </div>
          ))}
        </div>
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
    <Seq a={S.a} b={S.b}><Still n="after" v={TOP2} /></Seq>
    <Seq a={S.b} b={S.c}><Shoot /></Seq>
    <Seq a={S.c} b={S.d}><Compose n="compose1" from={S.c} tap={S.cTap} send={SZ._send1 as [number, number]} under="before" /></Seq>
    <Seq a={S.d} b={S.e}><LineBig from={S.d} /></Seq>
    <Seq a={S.e} b={S.f}><Chat n="chat1" /></Seq>
    <Seq a={S.f} b={S.g}><Blink from={S.f} swap={S.fSwap} /></Seq>
    <Seq a={S.g} b={S.h}><Still n="after_props" v={TOPZOOM} drift={0.03} pop={false} /></Seq>
    <Seq a={S.h} b={S.i}><Compose n="compose2" from={S.h} tap={S.hTap} send={SZ._send2 as [number, number]} under="after_props" /></Seq>
    <Seq a={S.i} b={S.i2}><Chat n="chat2" y0={321} rise={10} /></Seq>
    {/* 반전 — 물건은 다 치웠는데 한 입 먹은 쿠키는 쿠키라서 남았다 */}
    {/* 장면 심사 v1 답 4 「지워질 물건이 사라지는 순간을 화면 가득 또렷하게」 — 물건이 있는 받은 그림에서 물건이 없는 그림이 녹아든 뒤 다가간다 */}
    <Seq a={S.i2} b={S.j}><Twist from={S.i2} clear={S.iClear} spot={S.iSpot} push={S.iPush} bite={S.iBite} /></Seq>
    <Seq a={S.j} b={S.k}><Sweep from={S.j} a={S.jSweep[0]} b={S.jSweep[1]} /></Seq>
    {/* 끝 — 이 편에서 가장 센 결과를 다시 */}
    {/* 올리기 전 검사 r1 「19.46~24.46초 안 20.54초부터 1.5초 넘게 멎음」 — 전후 선이 멈춘 뒤 같은 사진이 3.7초였다. 「연출」 박(kNear)에 쿠키 판으로 한 번 다가간다 */}
    {/* 올리기 전 검사 r2 「20.54초부터 1.5초 넘게 멎음」 — 전후 선이 멈춘 뒤 같은 사진이 이어졌다. 「배경만 바꾼」에는 바뀐 배경(대리석 · 창가 빛) 자리로 다가간다 */}
    <Seq a={S.k} b={S.kNear}><Still n="after" v={BACKDROP} drift={0.03} /></Seq>
    <Seq a={S.kNear} b={CTA_FROM}><Still n="after" v={NEARPLATE} drift={0.035} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5.4초): 물건이 다 있는 받은 그림 → 0.9초 물건이 사라진 그림이 녹아듦 → 2.1초 한 입 쿠키로 다가감 → 2.7초 쿵 · 큰 글
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const q = 1 - interpolate(t, [SCENE.push, SCENE.push + 0.25], [0, 1], clamp);
  const r = inAt(t, SCENE.bite, 0.3);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <Twist from={0} clear={SCENE.clear} push={SCENE.push} bite={SCENE.bite} />
      <TagLine b="Gemini" i="쿠키 말고 다른 물건은 다 치워 줘" />
      <AbsoluteFill style={{ opacity: q, zIndex: 6 }}><BigBlock lines={['쿠키 말고', '다 [치워] 줘']} at={[0, 0]} size={112} from={0} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: r, transform: `translateY(${(1 - r) * 28}px)`, zIndex: 6 }}><BigBlock lines={['한 입 먹은 쿠키는', '[쿠키라서] 남았다']} at={[0, 0]} size={100} from={0} /></AbsoluteFill>
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.clear - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.2 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.bite - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 판매 사진
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <PhotoAt n="after" v={TOP2} />
    <PhotoEdge v={TOP2} />
    <TopShade />
    <TagLine b="Gemini" i="식탁 사진 한 장으로 받은 그림" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>식탁 위 쿠키 사진,</div>
      <div><span style={{ color: BUTTER }}>판매 사진</span>으로</div>
    </div>
  </AbsoluteFill>
);
