// synkbrief B80 「목도리 색 고민될 때 — 셀카 한 장에 세 색」 본편 — 수요 장부 synkbrief 3(사진 한 장으로 어울리는 색 미리 보기, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면 · 받은 그림(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(말풍선 · 입력 칸은 ChatGPT 화면의 것). 짚는 곳은 그 밖을 어둡게 누른다.
// 화면은 모두 2026-12-01 ChatGPT 보통 새 채팅에 실제로 보내고 받은 실험 E01이다(scripts/재료.py). 셀카는 GPT 이미지로 만든 가상 인물이다.
// 받은 그림은 세 칸(베이지 · 버건디 · 네이비)이고, 칸마다 얼굴 자리가 2px씩 밀려 있어 맞춰 오렸다 — 같은 자리에 겹치면 목도리만 바뀐다(손으로 고친 곳 없음).
// 본보기: synkbrief_경력칸_20261130(B79)의 판 · 큰 글 · 누름 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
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
const BG = `rgb(${(SZ._bg ?? [14, 14, 14]).join(',')})`; // ChatGPT 어두운 화면 바탕
const SHADE = '10,10,10';
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const PT = 600; // 판 윗변 — 큰 글 두 줄(332~560) 아래
const TEXT_TOP = 332;
const TAG_TOP = 286; // 올리기 전 검사 r4 「위 머리 자리 254 · 260px(안전선 269)」 — 밝은 얼굴 위에서 그림자 번짐까지 글로 잡혔다. 그림자를 좁히고 8px 내림
const MASTER = 0.8;
const BOX = { x0: 82, x1: 902, h: 808 };
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
const DIM = 'rgba(10,10,10,0.62)';
// 위 그늘 — 위 작은 줄(286px)과 큰 글 첫 줄 뒤 380px는 거의 검게 둔다. 올리기 전 검사 r4가 밝은 머리카락 · 얼굴을 위 작은 줄과 한 덩어리 글자로 잡아 「위 머리 자리 248~262px」를 띄웠다
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.95) 0px, rgba(${SHADE},0.95) 380px, rgba(${SHADE},0.78) ${Math.round(380 + (h - 380) * 0.45)}px, rgba(${SHADE},0) ${h}px)`;

// ── 받은 그림 한 칸(578 × 891)을 크게 — 점(칸 좌표 289, 315)이 화면 (cx, cy)에 오게 배율 k로 놓는다 ──
const PW = 578;
const PH = 891;
const MOLE = { x: 289, y: 315 };
type Swap = { imgs: string[]; at: number[] }; // imgs[i + 1]이 at[i]에 0.12초 동안 위에 겹쳐 나타난다
const Face: React.FC<{ t: number; k: number; cx: number; cy: number; swap: Swap; band?: { y0: number; y1: number; p: number }; shade?: number; below?: { y: number; p: number } }> = ({ t, k, cx, cy, swap, band, shade = 780, below }) => {
  const left = cx - MOLE.x * k;
  const top = cy - MOLE.y * k;
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      {swap.imgs.map((n, i) => {
        const o = i === 0 ? 1 : interpolate(t, [swap.at[i - 1], swap.at[i - 1] + 0.12], [0, 1], clamp);
        return o > 0 ? <Img key={i} src={img(n)} style={{ position: 'absolute', left, top, width: PW * k, height: PH * k, opacity: o }} /> : null;
      })}
      {/* 짚는 띠 — 그 밖(위 · 아래)을 누른다 */}
      {band && band.p > 0 ? (
        <>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: band.y0, background: DIM, opacity: band.p }} />
          <div style={{ position: 'absolute', left: 0, top: band.y1, width: 1080, height: 1920 - band.y1, background: DIM, opacity: band.p }} />
        </>
      ) : null}
      {/* 반전 — 위(얼굴)를 누르고 아래(목도리 · 코트)만 밝게 */}
      {below && below.p > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: below.y, background: DIM, opacity: below.p }} /> : null}
      {/* 올리기 전 검사 r4 「11.5초 위 머리 자리 256px」 — 밝은 머리카락이 위 작은 줄과 한 덩어리로 잡혔다. 위 그늘을 더 짙게 */}
      {shade > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: shade, background: TOP_SHADE(shade) }} /> : null}
    </AbsoluteFill>
  );
};
// 한 장면 v1(12-01) — 칸 폭을 화면 폭에(1.87배) 두니 위 330px가 검게 비었다. 칸 높이를 화면 높이에 맞춘다(양옆을 83px씩 자름)
const K_FULL_FACE = 1920 / PH; // 2.155
const HOOK = { k: K_FULL_FACE, cx: 540, cy: MOLE.y * K_FULL_FACE }; // 칸 윗변이 화면 0
const NEAR_K = 2.4;
const NEAR = { k: NEAR_K, cx: 540, cy: MOLE.y * NEAR_K }; // 눈 · 점 · 주근깨가 가운데(칸 윗변이 화면 0 — 144에 두니 다가가는 동안 위가 검게 비었다)
const LOW_K = 2.7;
const LOW_TOP = 1920 - PH * LOW_K; // 칸 아랫변이 화면 아랫변
const LOW = { k: LOW_K, cx: 540, cy: LOW_TOP + MOLE.y * LOW_K }; // 목도리 · 코트가 가운데

// 훅 · 끝 — 같은 얼굴, 목도리만 바뀐다. 천천히 다가간다
// 올리기 전 검사 r3 「18.92초 컷 앞뒤가 같은 그림(점프 컷)」 — 끝 칸은 고르기 칸이 끝난 버건디 그대로에서 이어 네이비 · 베이지로 바뀐다(imgs)
const SwapFace: React.FC<{ from: number; at: number[]; drift?: number; imgs?: string[] }> = ({ from, at, drift = 0.02, imgs = ['p_beige', 'p_burg', 'p_navy'] }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z = 1 + (f / FPS) * drift;
  return <Face t={t} k={HOOK.k * z} cx={HOOK.cx} cy={HOOK.cy} swap={{ imgs, at }} />;
};
// 눈 · 점 · 주근깨 자리를 크게, 목도리만 바뀐다. 장면 심사 v1 「눈 높이 띠만 밝고 나머지가 어두워 렌더 실수처럼 보인다」 — 누름 띠를 뺐다
const NearFace: React.FC<{ from: number; at: number[] }> = ({ from, at }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z = 1 + (f / FPS) * 0.025;
  return <Face t={t} k={NEAR.k * z} cx={NEAR.cx} cy={NEAR.cy} swap={{ imgs: ['p_beige', 'p_burg', 'p_navy'], at }} shade={700} />;
};
// 반전 — 베이지 칸 아래쪽(목도리 · 코트)을 크게. 「코트랑」에 한 번 흔들린다(누름은 장면 심사 v1 「렌더 실수처럼」으로 뺐다)
const LowBeige: React.FC<{ from: number; coat: number }> = ({ from, coat }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z = 1 + (f / FPS) * 0.02;
  const jolt = interpolate(t, [coat - 0.02, coat + 0.06, coat + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ transform: `translateX(${jolt * 6}px)` }}>
      <Face t={t} k={LOW.k * z} cx={LOW.cx} cy={LOW.cy} swap={{ imgs: ['p_beige'], at: [] }} shade={720} />
    </AbsoluteFill>
  );
};

// 고르기 흐름 — 보낸 셀카(회색 목도리) → 받은 그림 세 칸이 나란히 → 둘을 누르고 → 남은 칸이 화면 가득 커진다.
// 장면 심사 v1(넘김 · 2) 답 4 「첫 0.5초에 『내 얼굴엔 어떤 색?』 같은 질문을 띄우고 비교할 거리를 준다」에 따라 v2부터 이 흐름이 한 장면이다.
// 장면 심사 v3(넘김 · 2) 「처음 1.5초가 움직이지 않는다 · 누름 빛이 눈을 가린다」 — 훅은 0초부터 세 칸이 0.08초 사이로 차례로 뜨고, 누름 빛은 목도리 자리에 둔다
// 장면 v2 첫 판(12-01) — 받은 그림을 통째(1080 × 545)로 두니 얼굴이 작고 아래 700px가 검게 비었다(흠 장부 「화면작음어두움」).
// 세 칸을 가운데 300px씩만 오려 세로로 길게 나란히 둔다(그림 속 글 · 얼굴은 손대지 않음 — 칸마다 양옆 머리카락만 잘린다)
const COL_W = 356;
const COL_GAP = 6;
const COL_TOP = 690;
const COL_CROP = 139; // 칸 x 139~439
const COL_K = COL_W / 300;
const COL_H = PH * COL_K; // 1057
const ORDER = ['p_beige', 'p_burg', 'p_navy'];
const colX = (n: string) => ORDER.indexOf(n) * (COL_W + COL_GAP);
const SELFIE_K = 1920 / 1448;
// out[].say = 어두워진 칸 위에 띄우는 까닭(목도리 윗자락 · 칸 위에서 600px — 올리기 전 검사 r3 「아래 앱 글자 자리 1533px」로 790에서 올림)(장면 심사 v2 답 4 「칸이 어두워질 때마다 그 까닭을 얼굴 위에 짧게」) — 말과 같은 낱말만
// slide = 셀카 없이 세 칸이 처음부터 다 보이고 차례로 40px 올라와 앉는다(훅 — 이해 시험 r1 h 「0초에 두 얼굴이 겹쳐 흐리다」: 셀카 위로 칸이 녹아 들어오던 것을 뺐다)
const PickFlow: React.FC<{ from: number; gridIn: number; slide?: boolean; out?: { n: string; at: number; say?: string }[]; expand?: { n: string; at: number }; tapAt?: number }> = ({ from, gridIn, slide, out = [], expand, tapAt }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const g = slide ? 1 : inAt(t, gridIn, 0.28);
  const e = expand ? interpolate(t, [expand.at, expand.at + 0.55], [0, 1], { ...clamp, easing: EASE_IO }) : 0;
  const drift = 1 + (f / FPS) * 0.012;
  const L = (u: number, v: number) => u + (v - u) * e;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', isolation: 'isolate' }}>
      {g < 1 ? <Img src={img('selfie')} style={{ position: 'absolute', left: (1080 - 1086 * SELFIE_K * drift) / 2, top: 0, width: 1086 * SELFIE_K * drift, height: 1920 * drift, opacity: 1 - g }} /> : null}
      {g > 0
        ? ORDER.map((n, i) => {
            const isBig = expand?.n === n;
            const pi = inAt(t, gridIn + i * (slide ? 0.12 : 0.08), slide ? 0.35 : 0.28);
            const lift = (1 - pi) * (slide ? 40 : 30);
            const dim = out.find((o) => o.n === n);
            const pd = dim ? interpolate(t, [dim.at, dim.at + 0.15], [0, 1], clamp) : 0;
            // 칸(오린 창)과 그 안 그림 — 커질 칸은 창이 화면 가득으로, 그림이 화면 높이 배율로 간다
            const c0 = { x: colX(n), y: COL_TOP + lift, w: COL_W, h: COL_H };
            const c1 = { x: 0, y: 0, w: 1080, h: 1920 };
            const i0 = { x: colX(n) - COL_CROP * COL_K, y: COL_TOP + lift, w: PW * COL_K, h: COL_H };
            const k1 = K_FULL_FACE;
            const i1 = { x: 540 - MOLE.x * k1, y: 0, w: PW * k1, h: PH * k1 };
            const c = isBig ? { x: L(c0.x, c1.x), y: L(c0.y, c1.y), w: L(c0.w, c1.w), h: L(c0.h, c1.h) } : c0;
            const im = isBig ? { x: L(i0.x, i1.x), y: L(i0.y, i1.y), w: L(i0.w, i1.w), h: L(i0.h, i1.h) } : i0;
            const op = slide ? 1 : isBig ? pi : pi * (1 - e);
            return (
              <div key={n} style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, overflow: 'hidden', opacity: op, zIndex: isBig ? 2 : 1 }}>
                <Img src={img(n)} style={{ position: 'absolute', left: im.x - c.x, top: im.y - c.y, width: im.w, height: im.h }} />
                <div style={{ position: 'absolute', inset: 0, background: DIM, opacity: pd }} />
                {dim?.say ? (
                  <div style={{ position: 'absolute', left: 0, width: COL_W, top: 600, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 52, letterSpacing: '-0.04em', lineHeight: 1.15, color: '#fff', opacity: pd, transform: `translateY(${(1 - pd) * 16}px)`, textShadow: '0 2px 14px rgba(0,0,0,0.6)', whiteSpace: 'pre-line' }}>{dim.say}</div>
                ) : null}
              </div>
            );
          })
        : null}
      {tapAt !== undefined && expand ? <div style={{ position: 'absolute', inset: 0, zIndex: 4 }}><Tap t={t} at={tapAt} x={colX(expand.n) + COL_W / 2} y={COL_TOP + 820} /></div> : null}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 780, zIndex: 3, background: TOP_SHADE(780) }} />
    </AbsoluteFill>
  );
};

// ── 판(실제 화면) ──
const Pic: React.FC<{ n: string; k: number; x?: number; y: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ n, k, x, y, style, children }) => {
  const [w, h] = SZ[n];
  return (
    <div style={{ position: 'absolute', left: x ?? BOX.x0, top: y, width: w * k, height: h * k, ...style }}>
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
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.5 * a})` }} />; // 고리 무늬는 쓰지 않는다(유호님 11-20) — 테두리 없는 꽉 찬 빛
};
const Hover: React.FC<{ t: number; from: number; tap: number; x: number; y: number }> = ({ t, from, tap, x, y }) => {
  if (t >= tap + 0.08) return null;
  const a = interpolate(t, [from, from + 0.3], [0, 1], clamp);
  const breath = 0.5 + 0.5 * Math.sin((t - from) * Math.PI * 2 * 0.9);
  const press = interpolate(t, [tap - 0.22, tap], [0, 1], { ...clamp, easing: EASE_OUT });
  const r = (58 + 8 * breath) * (1 - 0.08 * press);
  const fill = 0.1 + 0.32 * press;
  const ring = Math.min(1, 0.45 + 0.3 * breath + 0.4 * press);
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${(fill + 0.12 * ring) * a})` }} />;
};

// 보내기 전 — 셀카를 붙이고 한 줄을 쓴 입력 칸과 보내기 단추. tap에 단추 자리에 누른 빛
// r1 첫 렌더 — 0.76배로 두니 입력 칸 글이 작고 아래 700px가 비었다. 0.88배로 키우고 가운데에 둔다(1배면 글이 화면 왼쪽 끝 30px에 붙는다)
const ComposePanel: React.FC<{ from: number; tap: number }> = ({ from, tap }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 0.88;
  const [w, h] = SZ.compose;
  const y = (BOX.h - h * k) / 2;
  const [sx, sy] = SZ._send;
  return (
    <Pic n="compose" k={k} x={(1080 - w * k) / 2} y={y}>
      <Hover t={t} from={from} tap={tap} x={sx * k} y={sy * k} />
      <Tap t={t} at={tap + 0.12} x={sx * k} y={sy * k} />
    </Pic>
  );
};
// 생각 중 → 받은 그림이 든 대화(실제 화면)
const K_CHAT = 0.93;
const ResultPanel: React.FC<{ from: number; res: number }> = ({ from, res }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const x = BOX.x0 + (BOX.x1 - BOX.x0 - 1075 * K_CHAT) / 2;
  const pr = inAt(t, res, 0.25);
  return (
    <>
      {t < res + 0.1 ? <Pic n="chat_think" k={K_CHAT} x={x} y={20} style={{ opacity: 1 - pr }} /> : null}
      {t >= res - 0.02 ? <Pic n="chat_result" k={K_CHAT} x={x} y={10 + (1 - pr) * 24} style={{ opacity: pr }} /> : null}
    </>
  );
};
// 보낸 한 줄을 글 그대로 크게(따옴표) — 줄마다 뜨는 초. [ ] = 버터 글자
// 이해 시험 r2 h · G 「6~8초 검은 화면에 한 문장이 천천히 떠 늘어진다」 — 보낸 셀카를 어둡게 깔고, 네 줄을 한 번에 띄운다
const LineBig: React.FC<{ from: number; at2: number; at3: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const lines = ['“[얼굴은 그대로],', '목도리 색만 베이지,', '버건디, 네이비로 바꿔서', '한 장에 나란히 보여 줘.”'];
  const p = inAt(t, from, 0.3);
  const z = 1 + (f / FPS) * 0.02;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {/* 글이 얼굴에 걸리지 않게 셀카를 아래로 내린다(눈이 화면 약 1290px) — 글은 머리카락 위 */}
      <Img src={img('selfie')} style={{ position: 'absolute', left: (1080 - 1086 * SELFIE_K * z) / 2, top: 640, width: 1086 * SELFIE_K * z, height: 1920 * z }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(14,14,14,1) 0px, rgba(14,14,14,1) 640px, rgba(10,10,10,0.72) 900px, rgba(10,10,10,0.6) 100%)' }} />
      <div style={{ position: 'absolute', left: 84, top: 470, fontFamily: KO, fontSize: 80, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.24, color: '#fff', whiteSpace: 'nowrap', opacity: p, transform: `translateY(${(1 - p) * 24}px)`, textShadow: '0 2px 18px rgba(0,0,0,0.5)' }}>
        {lines.map((l, i) => <div key={i} style={{ marginLeft: i === 0 ? '-0.2em' : undefined }}>{rich(l)}</div>)}
      </div>
    </AbsoluteFill>
  );
};

// 판 한 장 — 들어올 때 1.015배에서 내려앉고 천천히 다가간다. 판 아래 1428px부터는 바탕색으로 덮는다(안전선)
const SAFE_BOTTOM = 1428;
const Board: React.FC<{ pt?: number; drift?: number; rise?: number; origin?: string; pop?: boolean; children: React.ReactNode }> = ({ pt = PT, drift = 0.012, rise = 0, origin = `${BOX.x0}px 0px`, pop = true, children }) => {
  const f = useCurrentFrame();
  const z = (pop ? interpolate(f, [0, 8], [1.015, 1], { ...clamp, easing: EASE_OUT }) : 1) * (1 + (f / FPS) * drift);
  const cut = SAFE_BOTTOM - pt;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 0, top: pt, width: 1080, height: 1920 - pt, overflow: 'hidden', background: BG }}>
        <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-(f / FPS) * rise}px) scale(${z})`, transformOrigin: origin }}>{children}</div>
        <div style={{ position: 'absolute', left: 0, top: cut - 56, width: 1080, height: 1920, background: `linear-gradient(to bottom, rgba(14,14,14,0) 0px, ${BG} 56px, ${BG} 100%)` }} />
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 40, background: `linear-gradient(to bottom, ${BG} 0px, rgba(14,14,14,0) 40px)` }} />
      </div>
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리(lib/Ending.tsx의 표지 A 틀). @synkbrief는 키워드 DM이 없어 「아래 글」로 안내한다
// 보낸 한 줄 그대로(r1 첫 렌더의 「○○」 자리 표시는 고리 무늬처럼 보여 뺐다 — 유호님 11-20 고리 금지)
const CTA_PROMPT = ['“얼굴은 그대로, 목도리 색만', '베이지, 버건디, 네이비로 바꿔서', '한 장에 나란히 보여 줘.”'];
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
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.025})`, transformOrigin: '84px 600px' }}>
        {/* 이해 시험 r1 s · h · G 셋 다 「끝이 글 카드뿐이라 앞의 비교 장면보다 맥이 빠진다」 — 받은 세 색을 끝까지 아래에 둔다 */}
        <div style={line(500, 80, rise(2))}>색만 바꿔 쓰는 한 줄,</div>
        <div style={line(500 + 92, 80, rise(8))}><span style={{ color: BUTTER }}>영상 아래 설명에</span></div>
        <div style={line(500 + 184, 80, rise(14))}>남겨 뒀어요</div>
        <div style={{ ...line(830, 50, rise(18)), fontWeight: 700, lineHeight: 1.3, opacity: 0.95 * (rise(18).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
        <div style={{ position: 'absolute', left: 84, top: 1060, width: 912, height: 545, ...rise(4) }}>
          {ORDER.map((n, i) => (
            <div key={n} style={{ position: 'absolute', left: i * 306, top: 0, width: 300, height: 545, overflow: 'hidden' }}>
              <Img src={img(n)} style={{ position: 'absolute', left: -139 * (545 / 550), top: -150 * (545 / 550), width: PW * (545 / 550), height: PH * (545 / 550) }} />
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
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: size, letterSpacing: '-0.045em', lineHeight: size >= 104 ? 1.1 : 1.16, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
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
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 5px rgba(0,0,0,0.6)' }}>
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
  <AbsoluteFill style={{ background: `rgb(${SHADE})` }}>
    {/* 훅 — 같은 얼굴에서 목도리만 세 색(받은 그림 세 칸을 같은 자리에 겹침) */}
    <Seq a={S.a} b={S.b}><PickFlow from={S.a} gridIn={S.a} slide /></Seq>
    <Seq a={S.b} b={S.c}><Board drift={0.012} rise={6}><ComposePanel from={S.b} tap={S.bTap} /></Board></Seq>
    <Seq a={S.c} b={S.d}><LineBig from={S.c} at2={S.c2} at3={S.c3} /></Seq>
    <Seq a={S.d} b={S.e}><Board drift={0.015} rise={8}><ResultPanel from={S.d} res={S.dRes} /></Board></Seq>
    {/* 한 장면 — 눈 · 점 · 주근깨를 크게, 목도리만 바뀐다 */}
    <Seq a={S.e} b={S.f}><NearFace from={S.e} at={[S.e1, S.e2]} /></Seq>
    {/* 반전 — 베이지는 코트랑 한 몸 */}
    <Seq a={S.f} b={S.g}><LowBeige from={S.f} coat={S.fCoat} /></Seq>
    <Seq a={S.g} b={S.h}><PickFlow from={S.g} gridIn={S.g - 1} out={[{ n: 'p_beige', at: S.g - 1, say: '코트 색에\n묻혀' }, { n: 'p_navy', at: S.gNavy, say: '무겁고' }]} expand={{ n: 'p_burg', at: S.gExpand }} tapAt={S.gTap} /></Seq>
    {/* 끝 — 이 편에서 가장 센 장면을 다시 */}
    <Seq a={S.h} b={CTA_FROM}><SwapFace from={S.h} at={[S.h1, S.h2]} drift={0.025} imgs={['p_burg', 'p_navy', 'p_beige']} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용 v3(말 없이): 첫 프레임부터 받은 그림 세 칸과 물음 「목도리 세 색, / 나한테 맞는 건?」 → 1.0초 베이지가 어두워지며 「코트랑 한 몸」
// → 2.0초 네이비가 어두워지며 「무겁고」 → 2.9초 버건디를 누르고 커져 화면 가득, 큰 글 「저라면 버건디」
// v1(넘김 · 2): 같은 얼굴에서 목도리만 다섯 번 바뀌고 눈 띠로 다가감 — 「필터 시연 같다 · 띠가 렌더 실수 같다」
// v2(넘김 · 2): 회색 목도리 셀카에 물음 1.3초 → 세 칸 → 둘 누름 → 버건디 — 「첫 1.5초가 멈춰 있다 · 골라지는 까닭이 안 보인다」
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const q = 1 - interpolate(t, [SCENE.expand, SCENE.expand + 0.25], [0, 1], clamp);
  const r = inAt(t, SCENE.expand + 0.3, 0.3);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <PickFlow from={0} gridIn={-1} out={[{ n: 'p_beige', at: SCENE.out1, say: '코트랑\n한 몸' }, { n: 'p_navy', at: SCENE.out2, say: '무겁고' }]} expand={{ n: 'p_burg', at: SCENE.expand }} tapAt={SCENE.expand - 0.15} />
      <TagLine b="ChatGPT" i="셀카 한 장으로 받은 그림" />
      <AbsoluteFill style={{ opacity: q }}><BigBlock lines={['목도리 세 색,', '[나한테] 맞는 건?']} at={[0, 0]} size={112} from={0} /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: r, transform: `translateY(${(1 - r) * 28}px)` }}><BigBlock lines={['저라면', '[버건디]']} at={[0, 0]} size={112} from={0} /></AbsoluteFill>
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.out1 - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.22 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.out2 - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/tok.wav')} volume={0.2 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.expand - 0.35)} durationInFrames={45}><Audio src={staticFile('sfx/tick.wav')} volume={0.22 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.expand)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.2 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 그림 세 칸(영상과 같은 가운데 오림)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <TagLine b="ChatGPT" i="셀카 한 장으로 받은 그림" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap' }}>
      <div>목도리 색 고민,</div>
      <div><span style={{ color: BUTTER }}>셀카 한 장으로</span></div>
    </div>
    {ORDER.map((n) => (
      <div key={n} style={{ position: 'absolute', left: colX(n), top: COL_TOP, width: COL_W, height: COL_H, overflow: 'hidden' }}>
        <Img src={img(n)} style={{ position: 'absolute', left: -COL_CROP * COL_K, top: 0, width: PW * COL_K, height: COL_H }} />
      </div>
    ))}
  </AbsoluteFill>
);
