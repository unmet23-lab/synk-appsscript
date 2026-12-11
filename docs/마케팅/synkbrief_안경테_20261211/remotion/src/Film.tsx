// synkbrief B95 「안경 고르는데 내 얼굴이 안 보인다 — 셀카 한 장에 안경테 네 개」 본편 — 수요 장부 synkbrief 3(셀카 한 장으로 안경테를 써 보는 한 가지 일).
// 12-04 개편 축 ① 1초 시각 전후: 0.3초부터 흐린 얼굴(안경을 벗으면 이렇게 보인다) 위로 가운데 선이 밀려 가며 또렷한 네 칸이 드러난다(소리 없이도 읽힌다).
// 결(장부 머리말 「화면 결」): 실제 화면 · 받은 사진(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(입력 칸은 제미나이 화면의 것). 짚는 곳은 다가가서 보인다.
// 화면은 모두 2026-12-11 제미나이 웹(카본 모드)에 실제로 보내고 받은 실험 R3~R6이다(스크립트는 git 밖 ~/ego/synkbrief-glasses-20261211). 셀카는 PULSE 모델 M10 유찬으로 구운 예시.
// 본보기: synkbrief_가족사진_20261207(B90)의 판 · 큰 글 · 입력 칸 · 전후 · 얼굴 견줌 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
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
const BLUR = 26; // 안경을 벗은 눈 — 흐린 셀카(같은 사진에 흐림만)
const img = (n: string) => staticFile(`img/${n}.png`);
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.94) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TOP_DENSE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.99) 0px, rgba(${SHADE},0.985) 560px, rgba(${SHADE},0.6) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number; dense?: boolean }> = ({ h = 860, dense = false }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: dense ? TOP_DENSE(h) : TOP_SHADE(h), zIndex: 3 }} />;

// ── 사진(1080 × 1620 — 보낸 셀카 · 받은 네 칸 넷이 같은 크기) — 사진 점 (px, py)를 화면 (sx, sy)에 배율 k로 ──
const PW = 1080;
const PH = 1620;
const PTOP = 1920 - PH; // 300
type View = { k: number; px: number; py: number; sx: number; sy: number };
const FULL: View = { k: 1, px: 540, py: PH / 2, sx: 540, sy: PTOP + PH / 2 };
// 사진을 150px 내려 위 두 칸의 얼굴이 큰 글 아래에 오게 한다 — 아래 150px(옷)은 화면 밖
const LOW: View = { ...FULL, sy: FULL.sy + 150 };
// 받은 한 장의 네 칸 — 칸마다 보낸 셀카가 그 배율 · 자리로 들어 있다(2026-12-11 재어 봄: 세 칸은 0.5배 · 어긋남 2px 안, 투명테 칸만 0.47배 · (16, 30) 비켜 있음)
const PANEL: Record<string, { ox: number; oy: number; sc: number }> = {
  tl: { ox: 0, oy: 0, sc: 0.5 },
  tr: { ox: 540, oy: 0, sc: 0.5 },
  bl: { ox: 16, oy: 810 + 30, sc: 0.47 },
  br: { ox: 540, oy: 810, sc: 0.5 },
};
// 셀카 위의 구도 V를 받은 한 장의 그 칸에서 같은 얼굴 자리 · 같은 크기로 보는 구도로 옮긴다
const inPanel = (key: string, v: View): View => {
  const q = PANEL[key];
  return { k: v.k / q.sc, px: q.ox + v.px * q.sc, py: q.oy + v.py * q.sc, sx: v.sx, sy: v.sy };
};
// 얼굴이 화면 폭을 거의 채우는 「거울」 구도(셀카 기준)
const FACEV: View = { k: 1.3, px: 540, py: 760, sx: 540, sy: 1230 };
const PhotoAt: React.FC<{ n: string; v: View; opacity?: number; clip?: string; blur?: number }> = ({ n, v, opacity = 1, clip, blur = 0 }) => (
  <Img src={img(n)} style={{ position: 'absolute', left: v.sx - v.px * v.k, top: v.sy - v.py * v.k, width: PW * v.k, height: PH * v.k, opacity, clipPath: clip, filter: blur ? `blur(${blur}px)` : undefined }} />
);
const drifted = (v: View, f: number, d = 0.02): View => ({ ...v, k: v.k * (1 + (f / FPS) * d) });
const mix = (a: View, b: View, p: number): View => ({ k: a.k + (b.k - a.k) * p, px: a.px + (b.px - a.px) * p, py: a.py + (b.py - a.py) * p, sx: a.sx + (b.sx - a.sx) * p, sy: a.sy + (b.sy - a.sy) * p });
const PhotoEdge: React.FC<{ v: View }> = ({ v }) => {
  const top = v.sy - v.py * v.k;
  if (top <= 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: top - 2, width: 1080, height: 160, background: `linear-gradient(to bottom, ${BG} 0px, rgba(12,12,12,0) 160px)`, zIndex: 2 }} />;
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
// 입력 칸(셀카 + 쓴 한 줄) — 보낸 셀카를 뒤에 흐리게 깔고 가운데에, 화면 폭 가득(1.03배)
const Compose: React.FC<{ n: string; from: number; tap: number; under: string }> = ({ n, from, tap, under }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 1.03;
  const [w] = SZ[n];
  const send = SZ[`_send_${n}`];
  const y = 860 + interpolate(f, [0, 8], [18, 0], { ...clamp, easing: EASE_OUT }) - (f / FPS) * 8;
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

// 거울 — 화면 가득 같은 얼굴 자리에서 테만 바뀐다. sweep이 있으면 흐린 셀카에서 시작해 선이 밀려 가며 또렷한 얼굴이 드러나고,
// flips마다 다른 칸(테)으로 넘어가며, out이 있으면 그때 네 칸 한 장 전체로 물러난다(받은 한 장 그대로 — 손으로 붙인 것 없음)
const Mirror: React.FC<{ from: number; n: string; first: string; flips?: [number, string][]; sweep?: [number, number]; out?: number; drift?: number }> = ({ from, n, first, flips = [], sweep, out, drift = 0.025 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const key = flips.filter(([x]) => t >= x).map(([, k]) => k).pop() ?? first;
  const pop = sweep ? 1 : interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT });
  const fv = drifted({ ...FACEV, k: FACEV.k * pop }, f, drift);
  let gv = inPanel(key, fv);
  if (out !== undefined) gv = mix(gv, LOW, interpolate(t, [out - 0.1, out + 0.45], [0, 1], { ...clamp, easing: EASE_IO }));
  const flash = flips.reduce((m, [x]) => Math.max(m, interpolate(t, [x - 0.01, x + 0.03, x + 0.14], [0, 1, 0], clamp)), 0);
  const p = sweep ? interpolate(t, [sweep[0], sweep[1]], [0, 1], { ...clamp, easing: EASE_IO }) : 1;
  const xLine = Math.round(1080 * p);
  const boxL = gv.sx - gv.px * gv.k;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {p < 1 ? <PhotoAt n="before" v={fv} blur={BLUR} /> : null}
      <PhotoAt n={n} v={gv} clip={p < 1 ? `inset(0 ${Math.max(0, PW * gv.k - (xLine - boxL))}px 0 0)` : undefined} />
      <PhotoEdge v={gv} />
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 4, top: 560, width: 8, height: 1360, background: 'rgba(255,255,255,0.92)' }} /> : null}
      <div style={{ position: 'absolute', inset: 0, background: `rgba(255,255,255,${0.12 * flash})` }} />
      <TopShade h={700} dense />
    </AbsoluteFill>
  );
};

// 네 칸 한 장 — pick 때 고른 칸(투명테)만 밝게 남고 나머지 셋은 어두워진다
const Pick: React.FC<{ from: number; at: number; key_: string }> = ({ from, at, key_ }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z = interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT });
  const dv = drifted({ ...LOW, k: LOW.k * z }, f, 0.02);
  const d = interpolate(t, [at - 0.05, at + 0.25], [0, 0.62], { ...clamp, easing: EASE_OUT });
  const L = dv.sx - dv.px * dv.k;
  const T = dv.sy - dv.py * dv.k;
  const q = { tl: [0, 0], tr: [1, 0], bl: [0, 1], br: [1, 1] } as Record<string, number[]>;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n="r3" v={dv} />
      {Object.entries(q).filter(([k]) => k !== key_).map(([k, [i, j]]) => (
        <div key={k} style={{ position: 'absolute', left: L + i * 540 * dv.k, top: T + j * 810 * dv.k, width: 540 * dv.k, height: 810 * dv.k, background: `rgba(0,0,0,${d})` }} />
      ))}
      <PhotoEdge v={dv} />
      <TopShade h={700} />
    </AbsoluteFill>
  );
};

// 사진 한 곳을 창 하나에 — 사진 점 (cx, cy)가 창 가운데에 오게 배율 k로
const Pane: React.FC<{ n: string; cx: number; cy: number; left: number; top: number; width: number; height: number; k: number; opacity?: number }> = ({ n, cx, cy, left, top, width, height, k, opacity = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height, overflow: 'hidden', borderRadius: 22, opacity }}>
    <Img src={img(n)} style={{ position: 'absolute', left: width / 2 - cx * k, top: height / 2 - cy * k, width: PW * k, height: PH * k }} />
  </div>
);
const SmallLabel: React.FC<{ children: React.ReactNode; right?: number; left?: number; top: number }> = ({ children, right, left, top }) => (
  <div style={{ position: 'absolute', right, left, top, fontFamily: KO, fontWeight: 800, fontSize: 52, color: '#fff', letterSpacing: '-0.02em', textShadow: '0 2px 12px rgba(0,0,0,0.7)', whiteSpace: 'nowrap' }}>{children}</div>
);
// 얼굴 견줌 — 위 보낸 셀카, 아래 받은 사진 넷의 검은 뿔테 칸이 차례로(같은 얼굴 자리 · 같은 크기). 「네 번을 해 봐도」
const FACE = { cx: 540, cy: 760, k: 1.0 };
const FaceCompare: React.FC<{ from: number; flips: number[] }> = ({ from, flips }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const g = 1 + (f / FPS) * 0.02;
  const order = ['r3', 'r4', 'r5', 'r6'];
  const idx = Math.max(0, flips.filter((x) => t >= x).length - 1);
  const p = interpolate(t, [flips[0] - 0.12, flips[0] + 0.12], [0, 1], { ...clamp, easing: EASE_OUT });
  const blink = flips.reduce((m, x) => Math.max(m, interpolate(t, [x - 0.01, x + 0.04, x + 0.16], [0, 1, 0], clamp)), 0);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Pane n="before" cx={FACE.cx} cy={FACE.cy} left={24} top={640} width={1032} height={600} k={FACE.k * g} />
      <SmallLabel right={24 + 150} top={640 + 24}>보낸 셀카</SmallLabel>
      <div style={{ transform: `translateY(${(1 - p) * 40}px)`, opacity: p }}>
        {/* 받은 사진의 검은 뿔테 칸(오른쪽 위) — 칸이 반 크기라 배율을 두 배로 */}
        <Pane n={order[idx]} cx={540 + FACE.cx / 2} cy={FACE.cy / 2} left={24} top={1262} width={1032} height={600} k={FACE.k * 2 * g} />
        <div style={{ position: 'absolute', left: 24, top: 1262, width: 1032, height: 600, borderRadius: 22, background: `rgba(255,255,255,${0.16 * blink})` }} />
        <SmallLabel right={24 + 150} top={1262 + 24}>{idx + 1}번째</SmallLabel>
      </div>
      <TopShade h={640} />
    </AbsoluteFill>
  );
};

// 반전 — 지금 안경(보낸 셀카)과 받은 투명테 칸을 나란히, 「투명테가」에 두 창이 가운데로 붙고 「거의 같았어요」에 쿵
const Twin: React.FC<{ from: number; join: number; thud: number }> = ({ from, join, thud }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [join - 0.1, join + 0.35], [0, 1], { ...clamp, easing: EASE_IO });
  const enter = interpolate(f, [0, 8], [0, 1], { ...clamp, easing: EASE_OUT });
  const jolt = interpolate(t, [thud - 0.02, thud + 0.06, thud + 0.22], [0, 1, 0], clamp);
  const W = 500 + 16 * p;
  const H = 860;
  const gap = 56 - 48 * p;
  const left = (1080 - (W * 2 + gap)) / 2;
  const top = 700 + (1 - enter) * 30;
  const k = 1.18 * (1 + (f / FPS) * 0.02);
  // 장면 심사 v2(opus) 「비교 화면에서 두 얼굴이 작다 · 두 사진을 겹쳐 넘기는 식으로」 — 쿵 0.15초 뒤 두 창이 한 큰 창으로 합쳐지고
  // 그 안에서 선이 지금 안경 → 고른 투명테 → 다시 지금 안경으로 오간다(같은 얼굴 자리 · 같은 크기라 테만 바뀐다)
  // r1 이해 시험(볼이유 opus · sonnet): 16~18초 두 사진이 가만히 나란히 2초 넘게 멈춘다 → 「지금 거랑」에 바로 한 큰 창으로 합치고
  // 「뭐가 달라?」 동안 선이 지금 안경 → 고른 투명테로, 쿵 뒤 다시 지금 안경으로 오가게 해 「똑같네」가 말보다 먼저 눈으로 온다
  const m = interpolate(t, [join + 0.3, join + 0.6], [0, 1], { ...clamp, easing: EASE_IO });
  const BW = 1032;
  const BH = 1180;
  const kb = 1.5 * (1 + (f / FPS) * 0.015);
  const s1 = interpolate(t, [join + 0.7, join + 1.2], [0, 1], { ...clamp, easing: EASE_IO });
  const s2 = interpolate(t, [thud + 0.35, thud + 0.85], [0, 1], { ...clamp, easing: EASE_IO });
  const xs = Math.round(BW * (s2 > 0 ? s2 : s1));
  const moving = (s1 > 0 && s1 < 1) || (s2 > 0 && s2 < 1);
  const bl = PANEL.bl;
  const paneA = (o: number) => <Pane n="before" cx={540} cy={760} left={24} top={660} width={BW} height={BH} k={kb} opacity={o} />;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${jolt * 7}px)` }}>
      <div style={{ opacity: 1 - m }}>
        <Pane n="before" cx={540} cy={760} left={left} top={top} width={W} height={H} k={k} />
        {/* 고른 투명테 칸(왼쪽 아래) — 칸 안의 셀카 배율 · 자리로 옮겨 같은 얼굴 크기로 */}
        <Pane n="r3" cx={bl.ox + 540 * bl.sc} cy={bl.oy + 760 * bl.sc} left={left + W + gap} top={top} width={W} height={H} k={k / bl.sc} />
        <SmallLabel left={left + 60} top={top + 24}>지금 안경</SmallLabel>
        <SmallLabel left={left + W + gap + 28} top={top + 24}>고른 투명테</SmallLabel>
      </div>
      {m > 0 ? (
        <div style={{ opacity: m }}>
          {s2 > 0 ? <Pane n="r3" cx={bl.ox + 540 * bl.sc} cy={bl.oy + 760 * bl.sc} left={24} top={660} width={BW} height={BH} k={kb / bl.sc} /> : paneA(1)}
          <div style={{ position: 'absolute', left: 24, top: 660, width: BW, height: BH, overflow: 'hidden', borderRadius: 22, clipPath: `inset(0 ${BW - xs}px 0 0)` }}>
            {s2 > 0 ? <Pane n="before" cx={540} cy={760} left={0} top={0} width={BW} height={BH} k={kb} /> : <Pane n="r3" cx={bl.ox + 540 * bl.sc} cy={bl.oy + 760 * bl.sc} left={0} top={0} width={BW} height={BH} k={kb / bl.sc} />}
          </div>
          {moving ? <div style={{ position: 'absolute', left: 24 + xs - 4, top: 660, width: 8, height: BH, background: 'rgba(255,255,255,0.92)' }} /> : null}
          {/* 선 왼쪽이 새로 드러나는 판 — 첫 쓸기(s1)는 왼쪽이 고른 투명테, 둘째 쓸기(s2)는 왼쪽이 지금 안경 */}
          {/* 쓸기 중이 아니면 창 전체가 한 판이라 이름표도 하나 */}
          {moving ? <SmallLabel left={24 + 60} top={660 + 24}>{s2 > 0 ? '지금 안경' : '고른 투명테'}</SmallLabel> : <SmallLabel left={24 + 60} top={660 + 24}>{s1 >= 1 && s2 <= 0 ? '고른 투명테' : '지금 안경'}</SmallLabel>}
          {moving ? <SmallLabel right={24 + 150} top={660 + 24}>{s2 > 0 ? '고른 투명테' : '지금 안경'}</SmallLabel> : null}
        </div>
      ) : null}
      <TopShade h={640} dense />
    </AbsoluteFill>
  );
};

// 자료 안내 속 전후 한 장 — 0.4~1.3초 흐린 셀카 → 받은 네 칸, 2.1~3.0초 다시 흐린 셀카(선이 오간다)
const CtaSweep: React.FC<{ f: number; style: React.CSSProperties }> = ({ f, style }) => {
  const t = f / FPS;
  const W = 836;
  const H = 640;
  const k = W / PW;
  const cy = 620;
  const p1 = interpolate(t, [0.4, 1.3], [0, 1], { ...clamp, easing: EASE_IO });
  const p2 = interpolate(t, [2.1, 3.0], [0, 1], { ...clamp, easing: EASE_IO });
  const back = p2 > 0;
  const x = Math.round(W * (back ? p2 : p1));
  const moving = (p1 > 0 && p1 < 1) || (p2 > 0 && p2 < 1);
  const im: React.CSSProperties = { position: 'absolute', left: 0, top: H / 2 - cy * k, width: W, height: PH * k };
  const blurred: React.CSSProperties = { ...im, filter: `blur(${BLUR * k}px)` };
  // r1 이해 시험(GPT · sonnet) 「24초 네 칸 아래 두 얼굴이 잘린다」 → 받은 한 장의 검은 뿔테 칸(오른쪽 위) 하나만, 셀카와 같은 얼굴 자리 · 크기로
  const q = PANEL.tr;
  const k2 = k / q.sc;
  const tile: React.CSSProperties = { position: 'absolute', left: -q.ox * k2, top: H / 2 - (q.oy + cy * q.sc) * k2, width: PW * k2, height: PH * k2 };
  return (
    <div style={{ position: 'absolute', left: 84, top: 930, width: W, height: H, overflow: 'hidden', borderRadius: 18, ...style }}>
      {back ? <Img src={img('r3')} style={tile} /> : <Img src={img('before')} style={blurred} />}
      {back ? <Img src={img('before')} style={{ ...blurred, clipPath: `inset(0 ${W - x}px 0 0)` }} /> : <Img src={img('r3')} style={{ ...tile, clipPath: `inset(0 ${W - x}px 0 0)` }} />}
      {moving ? <div style={{ position: 'absolute', left: x - 4, top: 0, width: 8, height: H, background: 'rgba(255,255,255,0.92)' }} /> : null}
    </div>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「영상 아래 글」로 안내한다
const CTA_PROMPT = ['“얼굴은 그대로 두고, 안경테만', '둥근 금속테, 검은 뿔테, 투명테, 얇은 은테로', '바꿔서 네 칸 한 장으로 보여 줘.”'];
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
        <div style={line(420, 80, rise(2))}>붙이는 한 줄이랑 테 이름,</div>
        <div style={line(420 + 92, 80, rise(8))}><span style={{ color: BUTTER }}>영상 아래 글</span>에</div>
        <div style={line(420 + 184, 80, rise(14))}>적어 뒀어요</div>
        <div style={{ ...line(760, 38, rise(18)), fontWeight: 700, lineHeight: 1.34, opacity: 0.95 * (rise(18).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
      </div>
      <CtaSweep f={f} style={{ ...rise(4), top: 960 }} />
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
    {/* 훅 — 0프레임에 화면 가득 흐린 얼굴, 0.3초부터 같은 자리에서 선이 밀려 가며 또렷한 검은 뿔테 얼굴 → 박자마다 테가 바뀐다 */}
    <Seq a={S.a} b={S.b}><Mirror from={S.a} n="r3" first="tr" sweep={S.aSweep} flips={S.aFlip} /></Seq>
    <Seq a={S.b} b={S.c}><Compose n="compose" from={S.b} tap={S.bTap} under="before" /></Seq>
    <Seq a={S.c} b={S.d}><Mirror from={S.c} n="r3" first="tl" flips={S.cFlip} out={S.cOut} drift={0.015} /></Seq>
    <Seq a={S.d} b={S.e}><FaceCompare from={S.d} flips={S.dFlip} /></Seq>
    <Seq a={S.e} b={S.f}><Pick from={S.e} at={S.ePick} key_="bl" /></Seq>
    {/* 반전(원본 뼈대 18.1초 자리) — 지금 안경과 고른 투명테가 나란히 붙어 「거의 같은 테였어요」에 쿵 */}
    <Seq a={S.f} b={S.g}><Twin from={S.f} join={S.fJoin} thud={S.fThud} /></Seq>
    {/* 끝 — 가장 센 장면(흐린 얼굴 → 또렷한 얼굴 → 테가 바뀜)을 다시 — 「안경점 가기 전에, 셀카 한 장으로 먼저」 */}
    <Seq a={S.g} b={CTA_FROM}><Mirror from={S.g} n="r4" first="tr" sweep={S.gSweep} flips={S.gFlip} drift={0.02} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5초): 흐린 얼굴 → 같은 자리에서 또렷한 검은 뿔테 → 테가 바뀜 → 지금 안경 · 고른 투명테 나란히 → 쿵
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const zt = t >= SCENE.cut ? 1 : 0;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Sequence durationInFrames={sec(SCENE.cut)}>
        <Mirror from={0} n="r3" first="tr" sweep={SCENE.sweep} flips={SCENE.flips} />
      </Sequence>
      <Sequence from={sec(SCENE.cut)}>
        <Twin from={SCENE.cut} join={SCENE.join} thud={SCENE.thud} />
      </Sequence>
      <TagLine b={t < SCENE.cut ? 'Gemini' : '예시 이야기'} i={t < SCENE.cut ? '셀카 한 장으로' : '지금 안경 · 고른 투명테'} />
      {zt ? <BigBlock lines={['“지금 거랑 뭐가 달라?”', '[거의 같은 테]를 고름']} at={[0, SCENE.thud - 0.1]} size={96} from={0} /> : <BigBlock lines={['안경 벗으면 안 보이는 얼굴,', '[셀카 한 장]으로 써 봤어요']} at={[0, 0]} size={84} from={0} />}
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.1, 0.15, 0.15, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.sweep[0] - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      {SCENE.flips.map(([x], i) => <Sequence key={i} from={sec(x - 0.03)} durationInFrames={30}><Audio src={staticFile('sfx/tick.wav')} volume={0.12 * MASTER} /></Sequence>)}
      <Sequence from={sec(SCENE.thud - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 네 칸
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <PhotoAt n="r3" v={LOW} />
    <PhotoEdge v={LOW} />
    <TopShade h={700} />
    <TagLine b="Gemini" i="셀카 한 장으로" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 108, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>셀카 한 장에</div>
      <div><span style={{ color: BUTTER }}>안경테 네 개</span></div>
    </div>
  </AbsoluteFill>
);
