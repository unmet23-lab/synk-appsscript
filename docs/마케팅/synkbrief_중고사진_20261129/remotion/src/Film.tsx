// synkbrief B76 「중고거래 사진 올리기 전에」 본편 — 수요 장부 synkbrief 1번(사진 속 우리 집 단서, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다. 짚는 곳은 그 밖을 어둡게 누른다.
// 화면은 2026-11-29 ChatGPT 임시 채팅에 실제로 보낸 세 대화(E02 · A01 · R02)다(scripts/재료.py). 사진은 우리가 꾸민 판매 사진이다(지어낸 주소).
// 본뜬 코드: synkbrief_보내기전_20261129의 Film.tsx(판 · 누름 · 누른 빛 · 큰 글 · 작은 줄 · 자료 안내). 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import sizes from './sizes.json';
import { S, VO, TAGS, LINES, SOUNDS, BGM, FPS, CTA_FROM, END_FROM, TOTAL, SCENE, SCENE_DUR } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1);
const sec = (s: number) => Math.round(s * FPS);
type Box4 = [number, number, number, number];
const SZ = sizes as unknown as Record<string, [number, number]> & { _spots: Record<string, Box4> };
const SPOT = SZ._spots;
const BG = `rgb(${(SZ._bg as unknown as number[] ?? [14, 14, 14]).join(',')})`; // ChatGPT 어두운 화면 바탕
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const TEXT_TOP = 332;
const TAG_TOP = 278;
const MASTER = 0.8;
const BOX = { x0: 82, x1: 902 }; // 글이 든 조각을 두는 가로 자리(릴스 안전 영역)
const PT = 600; // 판 윗변 — 큰 글 두 줄(332~560) 아래
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
const DIM = 'rgba(14,14,14,0.66)';

// 그림 한 장 — 왼쪽 위 (x, y), 배율 k
const Pic: React.FC<{ n: string; k: number; x?: number; y: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ n, k, x, y, style, children }) => {
  const [w, h] = SZ[n];
  return (
    <div style={{ position: 'absolute', left: x ?? BOX.x0, top: y, width: w * k, height: h * k, ...style }}>
      <Img src={img(n)} style={{ position: 'absolute', left: 0, top: 0, width: w * k, height: h * k, display: 'block' }} />
      {children}
    </div>
  );
};

// 그림 안에서 [a, b](원본 y) 띠만 밝게 두고 나머지를 어둡게 누른다 — p = 누름 정도(0~1)
const Press: React.FC<{ n: string; k: number; bands: [number, number][]; p: number; dim?: string }> = ({ n, k, bands, p, dim = DIM }) => {
  if (p <= 0) return null;
  const [w, h] = SZ[n];
  const cuts: [number, number][] = [];
  let y = 0;
  for (const [a, b] of [...bands].sort((u, v) => u[0] - v[0])) { if (a > y) cuts.push([y, a]); y = Math.max(y, b); }
  if (y < h) cuts.push([y, h]);
  return <>{cuts.map(([a, b], i) => <div key={i} style={{ position: 'absolute', left: 0, top: a * k, width: w * k, height: (b - a) * k, background: dim, opacity: p }} />)}</>;
};

// 누르기 직전 — 보내기 단추 둘레에 옅은 둥근 빛이 숨 쉬듯 머물다 누를 때 짙어진다(화면 녹화의 「누른 곳 보이기」)
const Hover: React.FC<{ t: number; from: number; tap: number; x: number; y: number }> = ({ t, from, tap, x, y }) => {
  if (t >= tap + 0.08) return null;
  const a = interpolate(t, [from + 0.4, from + 0.7], [0, 1], clamp);
  const breath = 0.5 + 0.5 * Math.sin((t - from) * Math.PI * 2 * 0.9);
  const press = interpolate(t, [tap - 0.22, tap], [0, 1], { ...clamp, easing: EASE_OUT });
  const r = (58 + 8 * breath) * (1 - 0.08 * press);
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${(0.1 + 0.32 * press) * a})`, border: `4px solid rgba(255,255,255,${Math.min(1, 0.45 + 0.3 * breath + 0.4 * press) * a})` }} />;
};
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const p = interpolate(t, [at - 0.25, at, at + 0.5], [0, 0.35, 1], clamp);
  if (p <= 0 || p >= 1) return null;
  const r = 62 + 50 * p;
  const a = p < 0.35 ? p / 0.35 : (1 - p) / 0.65;
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.42 * a})`, border: `4px solid rgba(255,255,255,${0.85 * a})` }} />;
};

// 보내기 전 입력 칸(사진 + 한 줄) — 실제 화면 조각. tap에 보내기 단추 자리에 누른 빛
const ComposePanel: React.FC<{ from: number; tap: number; k?: number; x?: number; y?: number }> = ({ from, tap, k = (BOX.x1 - BOX.x0) / SZ.compose[0], x = BOX.x0, y = 60 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const [sx, sy] = SZ._send;
  return (
    <Pic n="compose" k={k} x={x} y={y + (1 - p) * 30} style={{ opacity: p, borderRadius: 40 * k, overflow: 'hidden' }}>
      <Hover t={t} from={from} tap={tap} x={sx * k} y={sy * k} />
      <Tap t={t} at={tap + 0.12} x={sx * k} y={sy * k} />
    </Pic>
  );
};

// 받은 답 — 실제 화면 조각. 밝게 둘 띠(원본 y) 밖은 눌러 둔다
// pressAt = 누름이 시작하는 때(from 기준 초). 음수면 처음부터 눌린 채로 뜬다(첫 컷 판정 v3 #66 「표를 읽을 시간 2초」 — 표는 곧 사진의 세 곳이 받는다)
const AnsPanel: React.FC<{ n: string; from: number; bands: [number, number][]; press?: number; k?: number; y?: number; pressAt?: number }> = ({ n, from, bands, press = 0.55, k = 1, y = 40, pressAt = 0.15 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const w = SZ[n][0] * k;
  return (
    <Pic n={n} k={k} x={w <= BOX.x1 - BOX.x0 + 1 ? BOX.x0 : (1080 - w) / 2} y={y + (1 - p) * 36} style={{ opacity: p }}>
      <Press n={n} k={k} bands={bands} p={interpolate(t, [from + pressAt, from + pressAt + 0.3], [0, press], clamp)} />
    </Pic>
  );
};

// 받은 답(처음 사진) — 상자 폭에 맞춘 실제 화면 한 장을 스크롤 없이 세우고, lead(「첫 줄부터」)에 굵은 첫 줄 두 줄만 남기고 나머지를 깊게 누른다
// 이해 시험 r4 h · G 「8초 받은 답 화면 글이 작고 읽을 것이 많다 · 『노출 위험 매우 높음』이 무엇인지」 — 읽을 것은 첫 줄 한 문장, 세 곳은 다음 칸의 사진이 받는다
const AnsLead: React.FC<{ n: string; from: number; lead: number; head: number; top?: number; bottom?: number }> = ({ n, from, lead, head, top = 340, bottom = 1342 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = (BOX.x1 - BOX.x0) / SZ[n][0];
  const p = inAt(t, from, 0.25);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 0, top, width: 1080, height: bottom - top, overflow: 'hidden' }}>
        <Pic n={n} k={k} x={BOX.x0} y={(1 - p) * 30} style={{ opacity: p }}>
          <Press n={n} k={k} bands={[[0, head]]} dim="rgba(14,14,14,0.9)" p={interpolate(t, [lead, lead + 0.35], [0, 1], { ...clamp, easing: EASE_OUT })} />
        </Pic>
      </div>
    </AbsoluteFill>
  );
};

// 받은 답의 첫 문단 — 사진 아래 띠(실제 화면 조각 · 표는 뺌). 띠는 ChatGPT 바탕색, 윗변에 옅은 그늘
const AnsStrip: React.FC<{ n: string; seqFrom: number; at: number; top?: number }> = ({ n, seqFrom, at, top = 1112 }) => {
  const f = useCurrentFrame();
  const t = seqFrom + f / FPS;
  const k = (BOX.x1 - BOX.x0) / SZ[n][0];
  const h = SZ[n][1] * k;
  const p = inAt(t, at, 0.28);
  if (t < at - 0.03) return null;
  return (
    <div style={{ position: 'absolute', left: 0, top: top + (1 - p) * 40, width: 1080, height: 1920 - top, background: BG, opacity: p, boxShadow: '0 -24px 48px 8px rgba(14,14,14,0.85)', zIndex: 3 }}>
      <Pic n={n} k={k} x={BOX.x0} y={(1420 - top - h) / 2} />
    </div>
  );
};

// 사진 판 — 사진 좌표의 상자들을 구멍으로 남기고 나머지를 어둡게 누른다(SVG 가림). 사진은 가로 40~921(오른쪽 단추 자리 밖), 윗변 PT
const PK = 0.86;
const PX = 40;
type Lit = { box: Box4; at: number };
const Holes: React.FC<{ t: number; lit: Lit[]; dark: number; k: number; w: number; h: number; pad?: number }> = ({ t, lit, dark, k, w, h, pad = 14 }) => {
  if (dark <= 0) return null;
  const id = `m${Math.round(k * 1000)}${lit.length}`;
  return (
    <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
      <defs>
        <mask id={id}>
          <rect x={0} y={0} width={w} height={h} fill="white" />
          {lit.map((l, i) => {
            const q = inAt(t, l.at, 0.2);
            const grow = 0.85 + 0.15 * q;
            const [x0, y0, x1, y1] = l.box;
            const cx = ((x0 + x1) / 2) * k;
            const cy = ((y0 + y1) / 2) * k;
            const hw = ((x1 - x0) / 2) * k + pad;
            const hh = ((y1 - y0) / 2) * k + pad;
            return <rect key={i} x={cx - hw * grow} y={cy - hh * grow} width={hw * 2 * grow} height={hh * 2 * grow} rx={18} fill="black" opacity={q} />;
          })}
        </mask>
      </defs>
      <rect x={0} y={0} width={w} height={h} fill="rgb(8,8,8)" opacity={0.72 * dark} mask={`url(#${id})`} />
    </svg>
  );
};

// 사진 한 장(전 · 가린 · 후) — 같은 자리, 같은 크기. lit = 밝게 남길 곳, zoom = 송장(또는 고지서)으로 다가감(0~1), zoomOut = 다시 물러남
const CENTER = (b: Box4): [number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
// 다가간 뒤 그 곳의 가운데가 오는 화면 자리 — 송장은 사진 오른쪽 끝, 고지서는 왼쪽 끝이라 안전 영역(가로 84~920) 안에 들게
const ZOOM_TO: Record<string, [number, number]> = { label: [500, 1090], bill: [580, 1090] };
const PhotoPanel: React.FC<{ from: number; n?: string; lit?: Lit[]; darkAt?: number; zoomAt?: number; zoomOut?: number; zoomDur?: number; zoomBox?: 'label' | 'bill'; drift?: number; enter?: boolean; top?: number }> = ({ from, n = 'photo', lit = [], darkAt, zoomAt, zoomOut, zoomDur = 0.55, zoomBox = 'label', drift = 0.01, enter = true, top = PT }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const [w, h] = SZ[n];
  const p = enter ? inAt(t, from, 0.25) : 1;
  const dark = darkAt === undefined ? 0 : inAt(t, darkAt, 0.3);
  const zin = zoomAt === undefined ? 0 : interpolate(t, [zoomAt, zoomAt + zoomDur], [0, 1], { ...clamp, easing: EASE_IO });
  const zout = zoomOut === undefined ? 0 : interpolate(t, [zoomOut, zoomOut + zoomDur], [0, 1], { ...clamp, easing: EASE_IO });
  const z = zin * (1 - zout);
  const s = (1 + (t - from) * drift) * (1 + 2.0 * z);
  const k = PK * s;
  const LABEL_C = CENTER(SPOT[zoomBox]);
  const [gx, gy] = ZOOM_TO[zoomBox];
  // 다가갈 때 송장 가운데가 처음 자리에서 화면 (500, 1090)까지 곧게 온다(첫 컷 판정 v1 #5 「확대 도중 송장 오른쪽이 화면 밖으로 잘림」)
  const c0x = PX + LABEL_C[0] * PK * (1 + (t - from) * drift);
  const c0y = top + LABEL_C[1] * PK * (1 + (t - from) * drift);
  const tx = c0x + (gx - c0x) * z - LABEL_C[0] * k;
  const ty = c0y + (gy - c0y) * z - LABEL_C[1] * k;
  return (
    <>
      {/* 다가가면 사진 가장자리 밖이 검게 비지 않게, 같은 사진을 화면 가득 흐리게 깐다(장면 심사 v7 답 4 「확대 화면 오른쪽의 검은 빈 띠」) */}
      {z > 0 ? <Img src={img(n)} style={{ position: 'absolute', left: -60, top: -60, width: 1200, height: 2040, objectFit: 'cover', filter: 'blur(36px) brightness(0.42)', opacity: Math.min(1, z * 1.6) }} /> : null}
      {/* 위 큰 글 자리의 그늘(올리기 전 검사 r3 「흰 글자가 판 없이 그림 위」) */}
      {z > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: 'linear-gradient(to bottom, rgba(10,10,10,0.92) 0%, rgba(10,10,10,0.82) 55%, rgba(10,10,10,0) 100%)', opacity: Math.min(1, z * 1.6), zIndex: 2 }} /> : null}
      {/* 다가가면 사진 좌우 끝을 흐린 바탕으로 녹인다 — 미학 맹검 02 「확대 때 좌우에 여백 기둥 · 경계가 뚝 끊김」(송장 · 고지서가 사진 끝에 붙어 있어 끝이 화면 안에 든다) */}
      <div style={{ position: 'absolute', left: tx, top: ty, width: w * k, height: h * k, opacity: p, ...(z > 0 ? { WebkitMaskImage: `linear-gradient(to right, transparent 0px, #000 ${110 * z}px, #000 calc(100% - ${110 * z}px), transparent 100%)`, maskImage: `linear-gradient(to right, transparent 0px, #000 ${110 * z}px, #000 calc(100% - ${110 * z}px), transparent 100%)` } : {}) }}>
        <Img src={img(n)} style={{ position: 'absolute', left: 0, top: 0, width: w * k, height: h * k, display: 'block' }} />
        <Holes t={t} lit={lit} dark={dark * (1 - 0.6 * z)} k={k} w={w * k} h={h * k} />
      </div>
    </>
  );
};

// 글자만 가린 사진 — 세 곳이 at에 모자이크로 바뀐다(같은 자리 · 같은 크기). ans 뒤로는 받은 답 판이 받는다
// darkAt를 주면 그때부터 창밖만 밝게 남기고 나머지를 누른다(「창밖이 아직」)
const MosaicPanel: React.FC<{ from: number; at: number; darkAt?: number }> = ({ from, at, darkAt }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const q = interpolate(t, [at, at + 0.25], [0, 1], clamp);
  return (
    <>
      <PhotoPanel from={from} enter={false} drift={0.01} />
      <div style={{ position: 'absolute', inset: 0, opacity: q }}><PhotoPanel from={from} n="mosaic" enter={false} drift={0.01} lit={darkAt === undefined ? [] : [{ box: SPOT.window, at: darkAt }]} darkAt={darkAt} /></div>
    </>
  );
};

// 전후 — 가린 사진이 오른쪽부터 흰 줄에 쓸려 커튼 치고 다시 찍은 사진으로(같은 자리 · 같은 크기)
const WipePanel: React.FC<{ from: number; at: number; dur?: number }> = ({ from, at, dur = 0.55 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = PK * (1 + (t - from) * 0.01);
  const w = SZ.photo[0] * k;
  const h = SZ.photo[1] * k;
  const d = interpolate(t, [at, at + dur], [w, 0], { ...clamp, easing: EASE_IO });
  return (
    <div style={{ position: 'absolute', left: PX, top: PT, width: w, height: h }}>
      <Img src={img('mosaic')} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, clipPath: `inset(0 ${w - d}px 0 0)` }} />
      <Img src={img('curtain')} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, clipPath: `inset(0 0 0 ${d}px)` }} />
      {t >= at && t < at + dur ? <div style={{ position: 'absolute', left: d - 4, top: -10, width: 8, height: h + 20, background: 'rgba(255,255,255,0.95)', boxShadow: '0 0 24px 8px rgba(255,255,255,0.45)' }} /> : null}
    </div>
  );
};

// 끝 — 처음 사진(세 곳 밝게) 옆에 다시 찍은 사진. 같은 크기
const PairPanel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = 0.445 * (1 + (t - from) * 0.022); // 올리기 전 검사 r5 「거의 멈춘 시간」 24.5 · 25.5초
  const w = SZ.photo[0] * k;
  const h = SZ.photo[1] * k;
  const p = inAt(t, from, 0.3);
  const q = inAt(t, from + 0.25, 0.3);
  const all: Lit[] = [{ box: SPOT.label, at: from - 1 }, { box: SPOT.bill, at: from - 1 }, { box: SPOT.sign, at: from - 1 }];
  return (
    <>
      <div style={{ position: 'absolute', left: 64, top: 650 + (1 - p) * 30, width: w, height: h, opacity: p, borderRadius: 18, overflow: 'hidden' }}>
        <Img src={img('photo')} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />
        {/* 처음 사진도 원래 사진이 보이게 반만 누른다 — 미학 맹검 04 「왼쪽이 시꺼멓게 눌려 전후 대조가 안 된다」 */}
        <Holes t={t} lit={all} dark={0.5} k={k} w={w} h={h} pad={8} />
      </div>
      <div style={{ position: 'absolute', left: 1080 - 64 - w, top: 650 + (1 - q) * 30, width: w, height: h, opacity: q, borderRadius: 18, overflow: 'hidden' }}>
        <Img src={img('curtain')} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />
      </div>
    </>
  );
};

// 보낸 한 줄을 글 그대로 크게 — 복사해 쓸 글
const AskBig: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.3);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 84, top: 660, fontFamily: KO, fontSize: 84, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.22, color: '#fff', whiteSpace: 'nowrap', opacity: p, transform: `translateY(${(1 - p) * 24}px) scale(${1 + (t - from) * 0.02})`, transformOrigin: '0 0' }}>
        <div>“이 사진에서</div>
        <div>우리 집을 알 수 있는</div>
        <div><span style={{ color: BUTTER }}>단서를</span> 찾아 줘”</div>
      </div>
    </AbsoluteFill>
  );
};

// 첫 칸 — 거실 창가의 의자(Omni o1 · 0.8초부터 — 커튼이 흔들리기 시작하는 자리). 찰칵(shot)에 하얗게 번쩍이고 찍힌 사진으로 넘어간다. 위에 큰 글이 앉을 그늘
const Room: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const flash = interpolate(t, [dur - 0.12, dur - 0.04, dur + 0.2], [0, 0.85, 0], clamp);
  return (
    <AbsoluteFill style={{ background: INK, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile('vid/o1.mp4')} muted startFrom={sec(0.8)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${1.02 + t * 0.012})` }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: 'linear-gradient(to bottom, rgba(10,10,10,0.82) 0%, rgba(10,10,10,0.62) 55%, rgba(10,10,10,0) 100%)' }} />
      {/* 번쩍임은 큰 글 자리(위 590px)를 비켜 간다 — 미학 맹검 01 「찰칵 번쩍임이 위 글자까지 덮어 안 읽힌다」 */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 590px, rgba(255,255,255,1) 780px)', opacity: flash }} />
    </AbsoluteFill>
  );
};
// 찍힌 사진 — 번쩍임이 걷히며 사진이 판 자리에 서고, 어두워지며 송장만 밝게 남은 뒤 송장으로 다가간다(장면 심사 v5 답 4)
const Shot: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const flash = interpolate(t, [from, from + 0.25], [0.6, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoPanel from={from} enter={false} lit={[{ box: SPOT.label, at: S.bDark + 0.05 }]} darkAt={S.bDark} zoomAt={S.bZoom} zoomDur={0.5} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 590px, rgba(255,255,255,1) 780px)', opacity: flash }} />
    </AbsoluteFill>
  );
};

// 판 바탕 — ChatGPT 어두운 바탕 위, 판 윗변 PT부터
const Board: React.FC<{ pt?: number; drift?: number; children: React.ReactNode }> = ({ pt = PT, drift = 0.012, children }) => {
  const f = useCurrentFrame();
  const z = interpolate(f, [0, 8], [1.015, 1], { ...clamp, easing: EASE_OUT }) * (1 + (f / FPS) * drift);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 0, top: pt, width: 1080, height: 1920 - pt, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${z})`, transformOrigin: '540px 0px' }}>{children}</div>
      </div>
    </AbsoluteFill>
  );
};
// 판 전체를 천천히 다가가게 — 사진 아래 답 띠 칸이 굳어 보이지 않게(올리기 전 검사 r5 「거의 멈춘 시간 23%」 — 18.5~19.5 · 22~23초)
const Drift: React.FC<{ rate?: number; children: React.ReactNode }> = ({ rate = 0.014, children }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ transform: `scale(${1 + (f / FPS) * rate})`, transformOrigin: '540px 600px' }}>{children}</AbsoluteFill>;
};
const Plain: React.FC<{ children: React.ReactNode }> = ({ children }) => <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>{children}</AbsoluteFill>;

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리(lib/Ending.tsx의 표지 A 틀). @synkbrief는 키워드 DM이 없어 「영상 아래 글」로 안내한다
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
        <div style={line(600, 88, rise(2))}>물어본 한 줄은</div>
        <div style={line(600 + 97 + 28, 88, rise(8))}><span style={{ color: BUTTER }}>영상 아래 글에</span></div>
        <div style={{ ...line(960, 54, rise(13)), fontWeight: 600, lineHeight: 1.3, opacity: 0.92 * (rise(13).opacity as number) }}>
          <div>“이 사진에서 우리 집을 알 수 있는</div>
          <div>단서를 찾아 줘”</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// 화살표 — SUIT의 「→」는 꺾쇠처럼 그려져(r1 「3곳 > 0곳」) 선으로 그린다(B78 첫 컷 검사 v10과 같은 고침)
const Arrow: React.FC<{ size: number; color?: string }> = ({ size, color = '#fff' }) => {
  const w = size * 0.9;
  return (
    <svg width={w} height={w} viewBox="0 0 100 100" style={{ display: 'inline-block', verticalAlign: '-0.06em', margin: '0 0.12em' }}>
      <path d="M8 50 H86 M60 22 L88 50 L60 78" fill="none" stroke={color} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};
// 줄 안의 [ ] = 버터 글자, 「→」 = 선 화살표
const arrows = (t: string, size: number, color?: string, key = 0) =>
  t.split('→').map((q, i) => <React.Fragment key={`${key}-${i}`}>{i > 0 ? <Arrow size={size} color={color} /> : null}{q}</React.Fragment>);
const rich = (l: string, size = 100) => l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{arrows(p.slice(1, -1), size, BUTTER, k)}</span> : <React.Fragment key={k}>{arrows(p, size, '#fff', k)}</React.Fragment>));

// 큰 글자가 곧 말 — 첫 줄은 구성 첫 프레임부터 서 있고, 다음 줄부터 28px 올라오며 뜬다
const BigBlock: React.FC<{ lines: string[]; at: number[]; size: number; from: number }> = ({ lines, at, size, from }) => {
  const f = useCurrentFrame();
  const first = sec(from);
  return (
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: size, letterSpacing: '-0.045em', lineHeight: size >= 100 ? 1.1 : 1.16, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
      {lines.map((s, k) => {
        const a = sec(at[k]);
        const p = a <= first ? 1 : interpolate(f, [a - 2, a + 4], [0, 1], { ...clamp, easing: EASE_OUT });
        return <div key={k} style={{ opacity: p, transform: `translateY(${(1 - p) * 28}px)` }}>{rich(s, size)}</div>;
      })}
    </div>
  );
};
const Big: React.FC = () => {
  const f = useCurrentFrame();
  const l = LINES.find((x) => f >= sec(x.from) && f < sec(x.to));
  return l ? <BigBlock lines={l.lines} at={l.at} size={l.size} from={l.from} /> : null;
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
const SrcTag: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap' }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);
const Tag: React.FC = () => {
  const f = useCurrentFrame();
  const g = TAGS.find((x) => f >= sec(x.from) && f < sec(x.to));
  return g ? <SrcTag b={g.b} i={g.i} /> : null;
};

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, BGM.t.map(sec), BGM.v, clamp) * MASTER} />
    {VO.map((o, i) => (
      <Sequence key={i} from={sec(o.t)}><Audio src={staticFile(`vo/${o.id}.wav`)} volume={MASTER} /></Sequence>
    ))}
    {SOUNDS.map((s, i) => (
      <Sequence key={`s${i}`} from={Math.max(0, sec(s.t))} durationInFrames={45}><Audio src={staticFile(s.src)} volume={s.vol * MASTER} /></Sequence>
    ))}
  </>
);

const Seq: React.FC<{ a: number; b: number; children: React.ReactNode }> = ({ a, b, children }) => (
  <Sequence from={sec(a)} durationInFrames={sec(b) - sec(a)}>{children}</Sequence>
);

// 답 조각에서 밝게 둘 띠(조각 y)
const ANS1_BANDS: [number, number][] = [[0, 120]]; // 「단서가 3곳이나 있습니다」 — 표는 눌러 둔다

const ALL_LIT = (a: number, b: number, c: number): Lit[] => [{ box: SPOT.label, at: a }, { box: SPOT.bill, at: b }, { box: SPOT.sign, at: c }];

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: INK }}>
    <Seq a={S.a} b={S.b}><Room dur={S.shot} /></Seq>
    <Seq a={S.b} b={S.c}><Shot from={S.b} /></Seq>
    <Seq a={S.c} b={S.d}><Board drift={0.012}><ComposePanel from={S.c} tap={S.cTap} /></Board></Seq>
    <Seq a={S.d} b={S.e}><AskBig from={S.d} /></Seq>
    {/* 받은 답 — 실제 화면(휴대폰 폭 360) 그대로 크게. 이해 시험 r2 s · h · G 「답 화면 글이 작다 · 같은 말을 큰 글로 되풀이해 늘어진다」 */}
    <Seq a={S.e} b={S.f}><Drift rate={0.016}><AnsLead n="ans1" from={S.e} lead={S.eLead} head={165} /></Drift></Seq>
    {/* 한 장면 — 사진이 어둡게 눌리고 짚은 세 곳이 말에 맞춰 차례로 밝게. 「집 주소까지」에 송장으로 다가간다 */}
    <Seq a={S.f} b={S.h}><Plain><PhotoPanel from={S.f} lit={ALL_LIT(S.fLabel, S.fBill, S.fSign)} darkAt={S.f + 0.05} zoomAt={S.g} zoomBox="bill" /></Plain></Seq>
    {/* 가린 사진 → 「창밖이」에 창밖만 밝게 남고 아래에 받은 답의 첫 문단. 이해 시험 r4 h · G 「18 · 22초 표의 글자가 작다」 — 표는 빼고 같은 자리의 사진이 받는다 */}
    <Seq a={S.h} b={S.i}><Plain><Drift><MosaicPanel from={S.h} at={S.hMos} darkAt={S.hAns} /><AnsStrip n="ans2" seqFrom={S.h} at={S.hAns + 0.1} /></Drift></Plain></Seq>
    <Seq a={S.i} b={S.j}><Plain><Drift><WipePanel from={S.i} at={S.iWipe} /><AnsStrip n="ans3" seqFrom={S.i} at={S.iAns} /></Drift></Plain></Seq>
    <Seq a={S.j} b={CTA_FROM}><Plain><PairPanel from={S.j} /></Plain></Seq>
    {/* 큰 글 · 위 작은 줄은 늘 맨 위 — 다가갈 때 깔리는 그늘(zIndex 2)이 글자를 덮어 흐려지던 것(r5 띠 2초 · 14초, 미학 맹검 02 「앞 장면 카피가 반투명 잔상으로」) */}
    <AbsoluteFill style={{ zIndex: 10 }}>
      <Big />
      <Tag />
    </AbsoluteFill>
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용 — 사진과 한 줄을 보냄(실제 입력 칸) → 받은 답 「단서가 3곳이나 있습니다」(실제 화면) →
// 사진이 어두워지고 송장 · 고지서 · 창밖 간판만 차례로 밝게 → 송장으로 다가가 「하늘숲아파트 203동 1104호」. 말 없이 그 장면의 화면과 소리만
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    {SCENE.ans > 0 ? <Seq a={0} b={SCENE.ans}><Plain><ComposePanel from={0} tap={SCENE.tap} k={1} x={42} y={640} /></Plain><SrcTag b="ChatGPT" i="사진 한 장과 한 줄" top={420} /></Seq> : null}
    {SCENE.ans >= 0 ? <Seq a={SCENE.ans} b={SCENE.photo}><Plain><AnsPanel n="ans1" from={SCENE.ans} bands={ANS1_BANDS} k={1} y={560} press={0.93} pressAt={-0.5} /></Plain><SrcTag b="ChatGPT" i="처음 찍은 사진에 받은 답" top={420} /></Seq> : null}
    <Seq a={SCENE.photo} b={SCENE_DUR}><Plain><PhotoPanel from={SCENE.photo} top={420} enter={false} lit={ALL_LIT(SCENE.label, SCENE.bill, SCENE.sign)} darkAt={SCENE.label - 0.05} zoomAt={SCENE.zoom} zoomOut={SCENE.zoomOut} /></Plain><SrcTag b="ChatGPT" i="사진에서 짚은 세 곳" top={280} /></Seq>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
    {SCENE.tap > 0 ? <Sequence from={sec(SCENE.tap - 0.2)} durationInFrames={45}><Audio src={staticFile('sfx/tick.wav')} volume={0.22 * MASTER} /></Sequence> : null}
    {SCENE.ans >= 0 ? <Sequence from={Math.max(0, sec(SCENE.ans - 0.05))} durationInFrames={45}><Audio src={staticFile('sfx/pop.wav')} volume={0.2 * MASTER} /></Sequence> : null}
    <Sequence from={sec(SCENE.label - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.22 * MASTER} /></Sequence>
    <Sequence from={sec(SCENE.bill - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/tok.wav')} volume={0.2 * MASTER} /></Sequence>
    <Sequence from={sec(SCENE.sign - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/tok.wav')} volume={0.2 * MASTER} /></Sequence>
    <Sequence from={sec(SCENE.zoom - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 사진(세 곳만 밝게)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <SrcTag b="ChatGPT" i="사진에서 짚은 세 곳" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap' }}>
      <div>이 의자 사진에</div>
      <div>우리 집 <span style={{ color: BUTTER }}>주소</span>가 있어요</div>
    </div>
    <PhotoPanel from={0} lit={ALL_LIT(-1, -1, -1)} darkAt={-1} enter={false} drift={0} />
  </AbsoluteFill>
);
