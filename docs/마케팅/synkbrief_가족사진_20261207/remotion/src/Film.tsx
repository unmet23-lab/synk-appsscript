// synkbrief B90 「가족사진 뒤의 낯선 사람 — 한 줄로 지웠는데 삼촌이었다」 본편 — 수요 장부 synkbrief 2(사진 한 장을 바꾸는 한 가지 일).
// 12-04 개편 축 ① 1초 시각 전후: 0.3초부터 가족사진 뒤에서 브이 하던 사람이 가운데 선이 밀려 가며 사라진다(소리 없이도 읽힌다).
// 결(장부 머리말 「화면 결」): 실제 화면 · 받은 사진(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(말풍선 · 입력 칸은 제미나이 화면의 것). 짚는 곳은 다가가서 보인다.
// 화면은 모두 2026-12-07 제미나이 웹에 실제로 보내고 받은 실험 G1~G4다(스크립트는 git 밖 ~/ego/synkbrief-familyphoto-20261207). 가족사진은 PULSE 모델로 구운 예시.
// 본보기: synkbrief_아이그림_20261206(B89)의 판 · 큰 글 · 입력 칸 · 전후 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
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
// 위 그늘 — 위 작은 줄(286px)과 큰 글 두 줄(332~560) 뒤는 거의 검게
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.94) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TOP_DENSE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.99) 0px, rgba(${SHADE},0.985) 560px, rgba(${SHADE},0.6) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number; dense?: boolean }> = ({ h = 860, dense = false }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: dense ? TOP_DENSE(h) : TOP_SHADE(h), zIndex: 3 }} />;

// ── 사진(1080 × 1620 — 보낸 가족사진 · 받은 사진 넷이 같은 크기 · 같은 자리, 어긋남 0을 재어 봄) — 사진 점 (px, py)를 화면 (sx, sy)에 배율 k로 ──
const PW = 1080;
const PH = 1620;
const PTOP = 1920 - PH; // 300
type View = { k: number; px: number; py: number; sx: number; sy: number };
const FULL: View = { k: 1, px: 540, py: PH / 2, sx: 540, sy: PTOP + PH / 2 };
// 사진을 150px 내려 뒤의 그분(사진 y 260~600)이 큰 글 아래(화면 710~1050)에 오게 한다 — 아래 150px(외투 끝)은 화면 밖
const LOW: View = { ...FULL, sy: FULL.sy + 150 };
// 뒤의 그분(사진 x 60~290 · y 260~600) — 다가간 구도. 사진 왼쪽 끝이 화면 왼쪽 끝에 붙게
// 장면 심사 v1(opus) 「빨간 패딩 남자가 위쪽 구석에 작아 놓치기 쉽다」 — 훅은 1.12배로 당겨 그분이 큰 글 바로 아래 왼쪽에 오게
// 이해 시험 r1 sonnet · haiku 「0~1초 빨간 패딩 남자가 매우 작다」 — 1.12 → 1.2배
const HOOK: View = { k: 1.2, px: 470, py: 700, sx: 540, sy: 1204 };
const UNCLE: View = { k: 2.7, px: 200, py: 430, sx: 540, sy: 1250 };
const PhotoAt: React.FC<{ n: string; v: View; opacity?: number; clip?: string }> = ({ n, v, opacity = 1, clip }) => (
  <Img src={img(n)} style={{ position: 'absolute', left: v.sx - v.px * v.k, top: v.sy - v.py * v.k, width: PW * v.k, height: PH * v.k, opacity, clipPath: clip }} />
);
const drifted = (v: View, f: number, d = 0.02): View => ({ ...v, k: v.k * (1 + (f / FPS) * d) });
const mix = (a: View, b: View, p: number): View => ({ k: a.k + (b.k - a.k) * p, px: a.px + (b.px - a.px) * p, py: a.py + (b.py - a.py) * p, sx: a.sx + (b.sx - a.sx) * p, sy: a.sy + (b.sy - a.sy) * p });
const PhotoEdge: React.FC<{ v: View }> = ({ v }) => {
  const top = v.sy - v.py * v.k;
  if (top <= 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: top - 2, width: 1080, height: 160, background: `linear-gradient(to bottom, ${BG} 0px, rgba(12,12,12,0) 160px)`, zIndex: 2 }} />;
};

// 받은 사진 한 장, 천천히 다가간다
const Still: React.FC<{ n: string; v?: View; drift?: number; pop?: boolean }> = ({ n, v = LOW, drift = 0.02, pop = true }) => {
  const f = useCurrentFrame();
  const z = pop ? interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT }) : 1;
  const dv = drifted({ ...v, k: v.k * z }, f, drift);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={n} v={dv} />
      <PhotoEdge v={dv} />
      <TopShade h={700} />
    </AbsoluteFill>
  );
};

// 전후 — 같은 입력 · 같은 크기 · 같은 자리. 가운데 선이 왼쪽에서 오른쪽으로 밀려 가며 `after`가 드러난다
const Sweep: React.FC<{ from: number; a: number; b: number; before: string; after: string; drift?: number; view?: View }> = ({ from, a, b, before, after, drift = 0.03, view = LOW }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [a, b], [0, 1], { ...clamp, easing: EASE_IO });
  const xLine = Math.round(1080 * p);
  const v = drifted(view, f, drift);
  const top = v.sy - v.py * v.k;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={before} v={v} />
      {/* 잘라내기는 사진 상자 기준 — 상자 왼쪽 끝을 빼서 화면의 선 자리에 맞춘다 */}
      <PhotoAt n={after} v={v} clip={`inset(0 ${Math.max(0, PW * v.k - (xLine - (v.sx - v.px * v.k)))}px 0 0)`} />
      <PhotoEdge v={v} />
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 4, top: Math.max(top, 560), width: 8, height: 1920 - Math.max(top, 560), background: 'rgba(255,255,255,0.92)' }} /> : null}
      <TopShade h={700} dense />
    </AbsoluteFill>
  );
};

// ── 판(실제 화면) ──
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
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.5 * a})` }} />;
};
const Hover: React.FC<{ t: number; from: number; tap: number; x: number; y: number }> = ({ t, from, tap, x, y }) => {
  if (t >= tap + 0.08) return null;
  const a = interpolate(t, [from, from + 0.3], [0, 1], clamp);
  const breath = 0.5 + 0.5 * Math.sin((t - from) * Math.PI * 2 * 0.9);
  const press = interpolate(t, [tap - 0.22, tap], [0, 1], { ...clamp, easing: EASE_OUT });
  const r = (58 + 8 * breath) * (1 - 0.08 * press);
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${(0.1 + 0.32 * press + 0.12 * Math.min(1, 0.45 + 0.3 * breath + 0.4 * press)) * a})` }} />;
};
// 입력 칸(사진 + 쓴 한 줄) — 보낸 사진을 뒤에 흐리게 깔고 가운데에
const Compose: React.FC<{ n: string; from: number; tap: number; under: string }> = ({ n, from, tap, under }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 1.0;
  const [w] = SZ[n];
  const send = SZ[`_send_${n}`];
  const y = 820 + interpolate(f, [0, 8], [18, 0], { ...clamp, easing: EASE_OUT }) - (f / FPS) * 6;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={under} v={drifted(LOW, f, 0.01)} opacity={0.35} />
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
      <TopShade h={640} dense />
    </AbsoluteFill>
  );
};

// 사진 한 곳을 창 하나에 — 사진 점 (cx, cy)가 창 가운데에 오게 배율 k로(창마다 같은 배율 · 같은 자리)
const Pane: React.FC<{ n: string; cx: number; cy: number; left: number; top: number; width: number; height: number; k: number; opacity?: number }> = ({ n, cx, cy, left, top, width, height, k, opacity = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height, overflow: 'hidden', borderRadius: 22, opacity }}>
    <Img src={img(n)} style={{ position: 'absolute', left: width / 2 - cx * k, top: height / 2 - cy * k, width: PW * k, height: PH * k }} />
  </div>
);
// 얼굴 견줌 — 위 보낸 사진, 아래 받은 사진 넷이 차례로 바뀐다(같은 배율 · 같은 자리). 「네 번을 해 봐도」
const FACES = { cx: 540, cy: 760 };
const FaceCompare: React.FC<{ from: number; flips: number[] }> = ({ from, flips }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const kk = 1.075 * (1 + (f / FPS) * 0.02);
  const order = ['g1', 'g2', 'g3', 'g4'];
  const idx = Math.max(0, flips.filter((x) => t >= x).length - 1);
  const p = interpolate(t, [flips[0] - 0.12, flips[0] + 0.12], [0, 1], { ...clamp, easing: EASE_OUT });
  // 넘길 때마다 0.12초 아주 옅게 밝아졌다 돌아온다 — 다른 판이 왔다는 표시(같은 자리라 바뀐 것이 안 보이므로)
  const blink = flips.reduce((m, x) => Math.max(m, interpolate(t, [x - 0.01, x + 0.04, x + 0.16], [0, 1, 0], clamp)), 0);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Pane n="before" cx={FACES.cx} cy={FACES.cy} left={24} top={640} width={1032} height={600} k={kk} />
      <div style={{ transform: `translateY(${(1 - p) * 40}px)`, opacity: p }}>
        <Pane n={order[idx]} cx={FACES.cx} cy={FACES.cy} left={24} top={1262} width={1032} height={600} k={kk} />
        <div style={{ position: 'absolute', left: 24, top: 1262, width: 1032, height: 600, borderRadius: 22, background: `rgba(255,255,255,${0.16 * blink})` }} />
        {/* 몇 번째 받은 사진인지 — 창 오른쪽 아래 작은 흰 글(색 상자 없이) */}
        <div style={{ position: 'absolute', right: 24 + 28, top: 1262 + 600 - 78, fontFamily: KO, fontWeight: 800, fontSize: 52, color: '#fff', letterSpacing: '-0.02em', textShadow: '0 2px 12px rgba(0,0,0,0.7)' }}>{idx + 1}번째</div>
      </div>
      <TopShade h={640} />
    </AbsoluteFill>
  );
};

// 반전 — 보낸 사진 속 뒤의 그분으로 다가간다(0.7초), 「삼촌이었어요」에 한 번 흔들린다
const UncleZoom: React.FC<{ from: number; thud: number }> = ({ from, thud }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  // 이해 시험 r1 sonnet · haiku 「16초 빨간 패딩 남자가 누군지 바로 안 이어진다」 — 훅과 같은 구도(가족사진 전체)에서 1.0초 동안 그분으로 다가가 같은 사진 속 사람임을 보인다
  const p = interpolate(f, [sec(0.15), sec(1.15)], [0, 1], { ...clamp, easing: EASE_IO });
  const v = drifted(mix(HOOK, UNCLE, p), Math.max(0, f - sec(1.15)), 0.03);
  const jolt = interpolate(t, [thud - 0.02, thud + 0.06, thud + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${jolt * 7}px)` }}>
      <PhotoAt n="before" v={v} />
      <PhotoEdge v={v} />
      <TopShade h={680} dense />
    </AbsoluteFill>
  );
};

// 자료 안내 속 전후 한 장 — 0.4~1.3초 보낸 사진 → 받은 사진, 2.1~3.0초 다시 보낸 사진(선이 오간다)
const CtaSweep: React.FC<{ f: number; style: React.CSSProperties }> = ({ f, style }) => {
  const t = f / FPS;
  const W = 836;
  const H = 640; // 아래 플랫폼 글 자리(1600~)를 비운다
  const k = W / PW;
  const cy = 600; // 사진 점 y — 그분(260~600)과 얼굴(600~1000)이 함께 든다
  const p1 = interpolate(t, [0.4, 1.3], [0, 1], { ...clamp, easing: EASE_IO });
  const p2 = interpolate(t, [2.1, 3.0], [0, 1], { ...clamp, easing: EASE_IO });
  const back = p2 > 0;
  const x = Math.round(W * (back ? p2 : p1));
  const under = back ? 'g2' : 'before';
  const over = back ? 'before' : 'g2';
  const moving = (p1 > 0 && p1 < 1) || (p2 > 0 && p2 < 1);
  const im: React.CSSProperties = { position: 'absolute', left: 0, top: H / 2 - cy * k, width: W, height: PH * k };
  return (
    <div style={{ position: 'absolute', left: 84, top: 930, width: W, height: H, overflow: 'hidden', borderRadius: 18, ...style }}>
      <Img src={img(under)} style={im} />
      <Img src={img(over)} style={{ ...im, clipPath: `inset(0 ${W - x}px 0 0)` }} />
      {moving ? <div style={{ position: 'absolute', left: x - 4, top: 0, width: 8, height: H, background: 'rgba(255,255,255,0.92)' }} /> : null}
    </div>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「영상 아래 글」로 안내한다
const CTA_PROMPT = ['“뒤에 지나가는 사람만 지워 줘.', '우리 가족 얼굴과 옷은 그대로.”'];
const CtaPart: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: 84, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  const enter = interpolate(f, [0, 6], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <p style={{ position: 'absolute', left: 84, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>따라 하는 AI</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.02})`, transformOrigin: '84px 600px' }}>
        <div style={line(420, 80, rise(2))}>지울 때 붙이는 한 줄,</div>
        <div style={line(420 + 92, 80, rise(8))}><span style={{ color: BUTTER }}>영상 아래 글</span>에</div>
        <div style={line(420 + 184, 80, rise(14))}>그대로 적어 뒀어요</div>
        <div style={{ ...line(760, 42, rise(18)), fontWeight: 700, lineHeight: 1.34, opacity: 0.95 * (rise(18).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
      </div>
      {/* 이해 시험 r1 셋 「끝이 검은 글 화면이라 힘이 빠진다 · 전후 두 장이 작아 뒤 사람이 점처럼 보인다」 — 한 장(836 × 640)으로 키우고
          그 안에서 선이 오가며 그분이 사라졌다 돌아온다(받은 사진 ↔ 보낸 사진) */}
      <CtaSweep f={f} style={rise(4)} />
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
    {/* 훅 — 0프레임에 뒤의 그분이 보이고, 0.3초부터 선이 밀려 가며 받은 사진(G2 — 뒤에는 담장만)이 드러난다 */}
    <Seq a={S.a} b={S.b}><Sweep from={S.a} a={S.aSweep[0]} b={S.aSweep[1]} before="before" after="g2" view={HOOK} /></Seq>
    <Seq a={S.b} b={S.c}><Compose n="compose" from={S.b} tap={S.bTap} under="before" /></Seq>
    {/* 받은 대화 — 받은 사진 윗변이 큰 글 바로 아래에 오게 올린다 */}
    <Seq a={S.c} b={S.d}><Chat n="chat" y0={-40} rise={16} /></Seq>
    <Seq a={S.d} b={S.e}><FaceCompare from={S.d} flips={S.dFlip} /></Seq>
    <Seq a={S.e} b={S.f}><Still n="g2" drift={0.025} /></Seq>
    {/* 반전(원본 뼈대 18.1초 자리를 앞당김) — 보낸 사진 속 뒤의 그분으로 다가가 「삼촌이었어요」에 쿵 */}
    <Seq a={S.f} b={S.g}><UncleZoom from={S.f} thud={S.fThud} /></Seq>
    {/* 끝 — 가장 센 장면(전후)을 거꾸로 다시: 받은 사진에서 선이 밀려 가며 그분이 돌아온다 — 「지우기 전에, 누군지부터」 */}
    <Seq a={S.g} b={CTA_FROM}><Sweep from={S.g} a={S.gSweep[0]} b={S.gSweep[1]} before="g2" after="before" drift={0.02} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5초): 가족사진 → 선이 밀려 가며 뒤의 사람이 사라짐 → 그분으로 다가감 → 쿵 「삼촌이었다」
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const z = interpolate(t, [SCENE.zoom - 0.2, SCENE.zoom], [0, 1], clamp);
  // 첫 컷 검사 v1 #5 — 앞 제목과 새 인용문이 겹쳐 바뀌어 획이 가렸다: 글은 겹치지 않고 한 번에 바꾼다
  const zt = t >= SCENE.zoom - 0.1 ? 1 : 0;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Sequence durationInFrames={sec(SCENE.zoom)}>
        <Sweep from={0} a={SCENE.sweep[0]} b={SCENE.sweep[1]} before="before" after="g2" view={HOOK} />
      </Sequence>
      <Sequence from={sec(SCENE.zoom - 0.2)}>
        <AbsoluteFill style={{ opacity: z }}><UncleZoom from={SCENE.zoom - 0.2} thud={SCENE.thud} /></AbsoluteFill>
      </Sequence>
      <TagLine b={t < SCENE.zoom ? 'Gemini' : '예시 사진'} i={t < SCENE.zoom ? '가족사진 한 장으로' : '뒤에 찍혔던 그분'} />
      <AbsoluteFill style={{ opacity: 1 - zt, zIndex: 6 }}><BigBlock lines={['가족사진 뒤에 찍힌 이분,', '[한 줄로] 지워 봤어요']} at={[0, 0]} size={88} from={0} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: zt, zIndex: 6 }}><BigBlock lines={['“나 왜 지웠어?”', '늦게 온 [삼촌이었어요]']} at={[0, SCENE.thud - 0.1]} size={104} from={0} /></AbsoluteFill>
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.1, 0.15, 0.15, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.sweep[0] - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.thud - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 보낸 가족사진(뒤에 그분)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <PhotoAt n="before" v={LOW} />
    <PhotoEdge v={LOW} />
    <TopShade h={700} />
    <TagLine b="Gemini" i="가족사진 한 장으로" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 108, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>가족사진 뒤</div>
      <div><span style={{ color: BUTTER }}>이분</span>, 누구세요?</div>
    </div>
  </AbsoluteFill>
);
