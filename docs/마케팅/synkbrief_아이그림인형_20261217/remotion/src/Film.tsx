// synkbrief B103 「아이 그림 한 장 — 그대로 인형이 됐다」 본편 — 수요 장부 synkbrief 6(아이 그림 한 장을 오래 간직하는 한 가지 일).
// 12-04 개편 축 ① 1초 시각 전후: 0.2초부터 냉장고 크레용 공룡 위로 선이 밀려 가며 같은 생김새의 봉제 인형 사진이 드러난다(소리 없이도 읽힌다).
// 결(장부 머리말 「화면 결」): 받은 사진(판)을 아래에 두고 위에는 그늘 위 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 더하지 않는다(「해는?」도 말풍선이 아니라 큰 글).
// 사진은 모두 2026-12-17 GPT 그림 실험 그대로다(손으로 고친 곳 없음 — 크기만). 크레용 그림은 GPT 그림으로 구운 예시 그림(아이 정보 없음).
// 본보기: synkbrief_한복프로필_20261214(B101)의 사진 구도 · 선 밀기 · 큰 글 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import { S, VO, TAGS, LINES, SOUNDS, BGM, FPS, CTA_FROM, END_FROM, TOTAL, SCENE, SCENE_DUR } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1);
const sec = (s: number) => Math.round(s * FPS);
const BG = 'rgb(12,12,12)';
const SHADE = '10,10,10';
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const TEXT_TOP = 344;
const TAG_TOP = 298;
const MASTER = 0.8;
const img = (n: string) => staticFile(`img/${n}.png`);
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.95) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number }> = ({ h = 760 }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: TOP_SHADE(h), zIndex: 3 }} />;

// ── 사진(1080 × 1620 — 크레용 그림 · 받은 인형 셋이 같은 크기) — 사진 점 (px, py)를 화면 (sx, sy)에 배율 k로 ──
const PW = 1080;
const PH = 1620;
type View = { k: number; px: number; py: number; sx: number; sy: number };
type Pt = { x: number; y: number };
// 사진을 200px 내려 공룡이 큰 글 아래에 오게 한다 — 아래 200px(바닥)은 화면 밖
const LOW: View = { k: 1, px: 540, py: PH / 2, sx: 540, sy: 300 + PH / 2 + 200 };
// 훅 — 공룡 전체(머리 끝까지)가 화면 안에 들어오게 조금 작게
const HOOK: View = { k: 0.94, px: 540, py: PH / 2, sx: 540, sy: 1250 };
// 끝 3초 — 같은 전후를 조금 더 크게(해가 큰 글 아래에 남게)
// 12-18 최종 확인 작은 흠: 1.06배에서는 발 다섯 개가 화면 아래로 잘렸다 → 해 끝(사진 y 65)부터 발끝(y 1365)까지 다 들어오게
const ENDV: View = { k: 1.0, px: 540, py: 1365, sx: 540, sy: 1880 }; // 발끝을 기준으로 위로만 커진다(폭은 화면 가득)
// 사진 속 같은 곳(1080 × 1620 기준) — 그대로인 곳을 나란히 짚을 때 쓴다
const SPOT: Record<string, { legs: Pt; body: Pt; face: Pt; sun?: Pt }> = {
  before: { legs: { x: 475, y: 1185 }, body: { x: 470, y: 905 }, face: { x: 905, y: 595 }, sun: { x: 833, y: 330 } },
  r3: { legs: { x: 470, y: 1110 }, body: { x: 500, y: 800 }, face: { x: 940, y: 410 } },
};
const drifted = (v: View, f: number, d = 0.02): View => ({ ...v, k: v.k * (1 + (f / FPS) * d) });
const PhotoAt: React.FC<{ n: string; v: View; clip?: string }> = ({ n, v, clip }) => (
  <Img src={img(n)} style={{ position: 'absolute', left: v.sx - v.px * v.k, top: v.sy - v.py * v.k, width: PW * v.k, height: PH * v.k, clipPath: clip }} />
);

// 사진 윗변을 바탕색으로 녹인다(그늘 안에서 딱딱한 가로 선이 보이지 않게)
const PhotoEdge: React.FC<{ v: View }> = ({ v }) => {
  const top = v.sy - v.py * v.k;
  if (top <= 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: top - 2, width: 1080, height: 220, background: `linear-gradient(to bottom, ${BG} 0px, rgba(12,12,12,0) 220px)`, zIndex: 2 }} />;
};

// 선 밀기 — a를 깔고, sweep 동안 왼쪽부터 b가 드러난다. jolt가 있으면 그때 화면이 한 번 흔들린다
const Sweep: React.FC<{ from: number; a: string; b: string; sweep: [number, number]; v: View; drift?: number; pop?: boolean; jolt?: number; punch?: number[] }> = ({ from, a, b, sweep, v, drift = 0.02, pop = false, jolt, punch = [] }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z0 = pop ? interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT }) : 1;
  const z = punch.reduce((m, x) => m * interpolate(t, [x - 0.02, x + 0.14, x + 0.9], [1, 1.06, 1.04], { ...clamp, easing: EASE_OUT }), z0);
  const dv = drifted({ ...v, k: v.k * z }, f, drift);
  const p = interpolate(t, sweep, [0, 1], { ...clamp, easing: EASE_IO });
  const L = dv.sx - dv.px * dv.k;
  const xLine = Math.round(1080 * p);
  const j = jolt === undefined ? 0 : interpolate(t, [jolt - 0.02, jolt + 0.06, jolt + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${j * 8}px)` }}>
      <PhotoAt n={a} v={dv} />
      {p > 0 ? <PhotoAt n={b} v={dv} clip={p < 1 ? `inset(0 ${Math.max(0, PW * dv.k - (xLine - L))}px 0 0)` : undefined} /> : null}
      <PhotoEdge v={dv} />
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 4, top: 600, width: 8, height: 1320, background: 'rgba(255,255,255,0.92)' }} /> : null}
      <TopShade />
    </AbsoluteFill>
  );
};

// 보낸 그림 — 휴대폰 사진 한 장 크기의 카드로 들어와 화면 가득까지 커지고(박마다 크기가 바뀐다), 「바꾸지 마」 뒤 선이 밀려 받은 인형(r3)
const SentGrow: React.FC<{ from: number; sweep: [number, number] }> = ({ from, sweep }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const g = interpolate(t, [from, from + 4.2], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0.2, 0.5, 1) });
  const enter = interpolate(f, [0, 9], [0, 1], { ...clamp, easing: EASE_OUT });
  const cw = interpolate(g, [0, 1], [640, 1080]);
  const ch = interpolate(g, [0, 1], [960, 1920]);
  const ctop = interpolate(g, [0, 1], [800, 0]) + (1 - enter) * 60;
  const rad = interpolate(g, [0, 1], [28, 0]);
  const rot = interpolate(g, [0, 1], [-2.2, 0]) * (1 - g);
  const k0 = 640 / PW;
  const v: View = drifted({ k: interpolate(g, [0, 1], [k0, LOW.k]), px: 540, py: 810, sx: 540, sy: interpolate(g, [0, 1], [1280, LOW.sy]) + (1 - enter) * 60 }, Math.max(0, f - sec(4.2)), 0.05);
  const p = interpolate(t, sweep, [0, 1], { ...clamp, easing: EASE_IO });
  const L = v.sx - v.px * v.k;
  const xLine = Math.round(1080 * p);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: (1080 - cw) / 2, top: ctop, width: cw, height: ch, borderRadius: rad, overflow: 'hidden', opacity: enter, transform: `rotate(${rot}deg)`, transformOrigin: '540px 1240px' }}>
        <div style={{ position: 'absolute', left: -(1080 - cw) / 2, top: -ctop, width: 1080, height: 1920 }}>
          <PhotoAt n="before" v={v} />
          {p > 0 ? <PhotoAt n="r3" v={v} clip={p < 1 ? `inset(0 ${Math.max(0, PW * v.k - (xLine - L))}px 0 0)` : undefined} /> : null}
          {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 4, top: 600, width: 8, height: 1320, background: 'rgba(255,255,255,0.92)' }} /> : null}
          {g > 0.6 ? <div style={{ opacity: (g - 0.6) / 0.4 }}><PhotoEdge v={v} /></div> : null}
        </div>
      </div>
      <TopShade />
    </AbsoluteFill>
  );
};

// 그대로인 곳 — 위 그림 · 아래 인형 두 칸이 말의 박마다 같은 곳(다리 → 점 → 입)으로 함께 다가간다
const Pair: React.FC<{ from: number; beat: number[] }> = ({ from, beat }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const keys = ['legs', 'body', 'face'] as const;
  const M = 24;
  const GAP = 14;
  const TOP = 640;
  const H = (1920 - TOP - M - GAP) / 2;
  const W = 1080 - 2 * M;
  const pick = (n: 'before' | 'r3'): { p: Pt; k: number } => {
    let i = 0;
    for (let q = 0; q < beat.length; q++) if (t >= beat[q]) i = q;
    const a = SPOT[n][keys[Math.max(0, i - 1)]];
    const b = SPOT[n][keys[i]];
    const m = i === 0 ? 1 : interpolate(t, [beat[i], beat[i] + 0.35], [0, 1], { ...clamp, easing: EASE_IO });
    const zoom = interpolate(t, [beat[i], beat[i] + 0.3, beat[i] + 1.2], [1.42, 1.56, 1.6], { ...clamp, easing: EASE_OUT });
    return { p: { x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m }, k: zoom };
  };
  const enter = interpolate(f, [0, 8], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {(['before', 'r3'] as const).map((n, row) => {
        const { p, k } = pick(n);
        const top = TOP + row * (H + GAP);
        const left = Math.min(0, Math.max(W - PW * k, W / 2 - p.x * k));
        const tp = Math.min(0, Math.max(H - PH * k, H / 2 - p.y * k));
        return (
          <div key={n} style={{ position: 'absolute', left: M, top: top + (1 - enter) * (row ? 60 : -60), width: W, height: H, overflow: 'hidden', borderRadius: 16, opacity: enter }}>
            <Img src={img(n)} style={{ position: 'absolute', left, top: tp, width: PW * k, height: PH * k }} />
          </div>
        );
      })}
      <TopShade h={680} />
    </AbsoluteFill>
  );
};

// 반전 — 해 없는 인형 → 「해는?」에 그림의 해로 다가감 → 「해도 같이」에 인형으로 돌아와 → 「보냈더니」에 쿵, 선이 밀려 해까지 있는 인형(h1)
const SunTurn: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const asking = t >= S.dAsk && t < S.dBack;
  if (asking) {
    const sun = SPOT.before.sun as Pt;
    const k = interpolate(t, [S.dAsk, S.dAsk + 0.2, S.dAsk + 0.35, S.dBack], [1.6, 2.15, 2.05, 2.6], { ...clamp, easing: EASE_OUT });
    const pan = interpolate(t, [S.dAsk, S.dBack], [-90, 70], clamp);
    const rot = interpolate(t, [S.dAsk, S.dAsk + 0.35, S.dBack], [-3, 1.5, 0], clamp);
    const v: View = { k, px: sun.x + pan, py: sun.y, sx: 540, sy: 1180 };
    return (
      <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
        <div style={{ position: "absolute", inset: 0, transform: `rotate(${rot}deg)`, transformOrigin: "540px 1180px" }}><PhotoAt n="before" v={v} /></div>
        <TopShade />
      </AbsoluteFill>
    );
  }
  const start = t < S.dAsk ? from : S.dBack;
  return (
    <Sequence from={sec(start - from)}>
      <Sweep from={start} a="r3" b="h1" sweep={S.dSweep} v={HOOK} drift={0.03} pop={start !== from} jolt={S.dThud} punch={t < S.dAsk ? [S.d + 0.1] : []} />
    </Sequence>
  );
};

// 자료 안내 속 전후 한 장 — 0.4~1.2초 크레용 그림 → 해까지 있는 인형 한 번만 밀고, 결과(인형)에서 멈춘다(12-18 최종 확인: 그림으로 되돌아가면 엔딩 앞이 출발점이 된다)
const CtaSweep: React.FC<{ f: number; style: React.CSSProperties }> = ({ f, style }) => {
  const t = f / FPS;
  const W = 912;
  const H = 600;
  const k = (W / PW) * 0.92;
  const cy = 700;
  const p1 = interpolate(t, [0.4, 1.2], [0, 1], { ...clamp, easing: EASE_IO });
  const x = Math.round(W * p1);
  const moving = p1 > 0 && p1 < 1;
  const z = 1 + Math.max(0, t - 1.2) * 0.03;
  const im: React.CSSProperties = { position: 'absolute', left: W / 2 - 540 * k, top: H / 2 - cy * k, width: PW * k, height: PH * k, transform: `scale(${z})`, transformOrigin: `${540 * k}px ${cy * k}px` };
  return (
    <div style={{ position: 'absolute', left: 84, width: W, height: H, overflow: 'hidden', borderRadius: 18, ...style }}>
      <Img src={img('before')} style={im} />
      <Img src={img('h1')} style={{ ...im, clipPath: `inset(0 ${(W - x) / z}px 0 0)` }} />
      {moving ? <div style={{ position: 'absolute', left: x - 4, top: 0, width: 8, height: H, background: 'rgba(255,255,255,0.92)' }} /> : null}
    </div>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「아래 설명」(캡션 · 설명란 · 틱톡 글)으로 안내한다
const CTA_PROMPT = ['“이 그림 그대로, 진짜', '봉제 인형 사진으로 만들어 줘.', '다리 개수랑 색, 표정은', '바꾸지 마.”'];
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
        <div style={line(420, 84, rise(2))}>인형 만드는 한 줄,</div>
        <div style={line(420 + 96, 84, rise(8))}><span style={{ color: BUTTER }}>아래 설명</span>에</div>
        <div style={line(420 + 192, 84, rise(14))}>그대로 있어요</div>
        <div style={{ ...line(736, 62, rise(18)), fontWeight: 700, lineHeight: 1.2, opacity: 0.95 * (rise(18).opacity as number) }}>{CTA_PROMPT.map((l, k) => <div key={k}>{l}</div>)}</div>
      </div>
      <CtaSweep f={f} style={{ ...rise(4), top: 1060 }} />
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
    {/* 훅 — 0프레임에 화면 가득 냉장고 크레용 공룡, 0.2초부터 같은 자리에서 선이 밀려 가며 봉제 인형 사진 */}
    <Seq a={S.a} b={S.b}><Sweep from={S.a} a="before" b="r3" sweep={S.aSweep} v={HOOK} drift={0.025} punch={[S.aPunch]} /></Seq>
    {/* 보낸 그림과 한 줄 → 「바꾸지 마」 뒤 받은 인형 */}
    <Seq a={S.b} b={S.c}><SentGrow from={S.b} sweep={S.bSweep} /></Seq>
    {/* 그대로인 곳 — 다리 → 점 → 입 */}
    <Seq a={S.c} b={S.d}><Pair from={S.c} beat={S.cBeat} /></Seq>
    {/* 반전(원본 뼈대 약 60% 자리) — 「해는?」 → 「해도 같이」 → 「보냈더니」에 쿵, 해까지 있는 인형 */}
    <Seq a={S.d} b={S.g}><SunTurn from={S.d} /></Seq>
    {/* 끝 3초 — 가장 센 장면(크레용 그림 → 해까지 있는 인형)을 더 크게 다시 */}
    <Seq a={S.g} b={CTA_FROM}><Sweep from={S.g} a="before" b="h1" sweep={S.gSweep} v={ENDV} pop drift={0.025} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5초): 크레용 공룡 → 같은 생김새 인형 → 「해는?」 그림의 해 → 쿵, 선이 밀려 해까지 있는 인형
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const second = t >= SCENE.cut;
  const sun = SPOT.before.sun as Pt;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Sequence durationInFrames={sec(SCENE.cut)}>
        <Sweep from={0} a="before" b="r3" sweep={SCENE.sweep} v={HOOK} />
      </Sequence>
      <Sequence from={sec(SCENE.cut)} durationInFrames={sec(SCENE.thud - 0.3 - SCENE.cut)}>
        <AbsoluteFill style={{ background: BG }}><PhotoAt n="before" v={{ k: 2.0, px: sun.x, py: sun.y, sx: 540, sy: 1180 }} /><TopShade /></AbsoluteFill>
      </Sequence>
      <Sequence from={sec(SCENE.thud - 0.3)}>
        <Sweep from={SCENE.thud - 0.3} a="r3" b="h1" sweep={SCENE.back} v={LOW} pop jolt={SCENE.thud} />
      </Sequence>
      <TagLine b={second ? '예시 이야기' : 'ChatGPT 그림'} i={second ? '한 줄 더 보냈더니' : '아이 그림 · 받은 사진'} />
      {second
        ? <BigBlock lines={t < SCENE.thud ? ['“해는?”'] : ['[해까지] 같이', '인형 사진이 됐어요']} at={[0, 0]} size={t < SCENE.thud ? 120 : 96} from={0} />
        : <BigBlock lines={['아이 공룡 그림이,', '[인형 사진]이 됐어요']} at={[0, 0]} size={104} from={0} />}
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.06, 0.085, 0.085, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.sweep[0] - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.thud - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 해까지 있는 인형
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <PhotoAt n="h1" v={LOW} />
    <PhotoEdge v={LOW} />
    <TopShade />
    <TagLine b="ChatGPT 그림" i="아이 그림 한 장으로" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 108, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>아이 공룡 그림,</div>
      <div><span style={{ color: BUTTER }}>인형 사진</span>으로</div>
    </div>
  </AbsoluteFill>
);
