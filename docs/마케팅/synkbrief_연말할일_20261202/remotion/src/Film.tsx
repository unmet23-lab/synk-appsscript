// synkbrief B84 「연말 할 일 24개 — ChatGPT가 먼저 묻고, 오늘은 2개만」 본편 — 수요 장부 synkbrief 7번(머릿속 할 일을 ChatGPT가 물어보며 정리, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선 · 위 작은 출처 줄은 더하지 않는다. 짚는 줄 · 칸은 그 밖을 어둡게 누른다.
// 화면은 모두 2026-12-02 ChatGPT 임시 채팅에 실제로 보내고 받은 화면이다(그냥 나눔 A2 · 세 번 묻게 함 B1). 할 일 목록과 답한 사정은 우리가 지어낸 가상 직장인의 것이다.
// 지난 편들에서 배운 것: 글이 든 조각은 처음부터 안전선(가로 82~902 · 아래 1408) 안에 두고, 판 다가감은 작게 둔다(여행 동선 편 최종 확인 미흡 · 글자 가림).
// 첫 칸은 Omni 1.2 Flash로 구운 밤 책상 영상(할 일 포스트잇 앞에서 허공에 멈춘 손가락, 영상칸/)이다. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import sizes from './sizes.json';
import { S, VO, LINES, SOUNDS, BGM, FPS, TOTAL, CTA_FROM, END_FROM, SCENE, SCENE_DUR } from './timeline';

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
const MASTER = 0.8;
const BOX = { x0: 82, x1: 902, h: 808 }; // 판 안에서 글이 든 조각을 두는 상자(화면 600~1408)
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
const DIM = 'rgba(14,14,14,0.7)'; // 짚는 줄 밖을 누르는 어둠(ChatGPT 바탕색)
const K = (BOX.x1 - BOX.x0) / 1075; // 화면 폭 조각(1075px)을 상자 폭에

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
const Press: React.FC<{ n: string; k: number; bands: [number, number][]; p: number }> = ({ n, k, bands, p }) => {
  if (p <= 0) return null;
  const [w, h] = SZ[n];
  const cuts: [number, number][] = [];
  let y = 0;
  for (const [a, b] of [...bands].sort((u, v) => u[0] - v[0])) { if (a > y) cuts.push([y, a]); y = Math.max(y, b); }
  if (y < h) cuts.push([y, h]);
  return (
    <>
      {cuts.map(([a, b], i) => (
        <div key={i} style={{ position: 'absolute', left: 0, top: a * k, width: w * k, height: (b - a) * k, background: DIM, opacity: p }} />
      ))}
    </>
  );
};

// 체크리스트의 [x0, x1](원본 x) 칸만 밝게 — top(원본 y)부터 아래의 왼쪽 · 오른쪽 칸을 누른다(머리 줄은 그대로)
const ColPress: React.FC<{ n: string; k: number; col: [number, number]; top: number; p: number }> = ({ n, k, col, top, p }) => {
  if (p <= 0) return null;
  const [w, h] = SZ[n];
  return (
    <>
      <div style={{ position: 'absolute', left: 0, top: top * k, width: col[0] * k, height: (h - top) * k, background: DIM, opacity: p }} />
      <div style={{ position: 'absolute', left: col[1] * k, top: top * k, width: (w - col[1]) * k, height: (h - top) * k, background: DIM, opacity: p }} />
    </>
  );
};

// 누른 자리 — 화면 녹화의 「누른 곳 보이기」처럼 흰 둥근 빛이 한 번 퍼진다
const TAP_LEAD = 0.25;
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const p = interpolate(t, [at - TAP_LEAD, at, at + 0.5], [0, 0.35, 1], clamp);
  if (p <= 0 || p >= 1) return null;
  const r = 62 + 50 * p;
  const a = p < 0.35 ? p / 0.35 : (1 - p) / 0.65;
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.42 * a})`, border: `4px solid rgba(255,255,255,${0.85 * a})` }} />;
};

// 입력 칸(보내기 전) — 할 일 목록은 눌러 덩어리로만, 붙인 줄과 아래 단추 줄은 밝게. tap에 보내기 단추를 누른 빛
const SEND: [number, number] = [970, 600]; // 조각 안 보내기 단추 가운데(원본 px)
const KC = 0.9; // 입력 칸은 글이 원본 x 900 안이라 크게(왼쪽 40 — 글 오른쪽 끝 850, 안전선 902 안)
const KH = 0.86; // 체크리스트는 셋째 칸 글이 원본 x 979까지라 오른쪽 끝 892에 맞춘다(왼쪽 50)
const ComposePanel: React.FC<{ n: 'composeA' | 'composeB'; from: number; tap: number; band: [number, number] }> = ({ n, from, tap, band }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const [, h] = SZ[n];
  const k = KC;
  const press = interpolate(t, [from, from + 0.35], [0.5, 1], clamp);
  return (
    <Pic n={n} k={k} x={40} y={(BOX.h - h * k) / 2 - 20}>
      <Press n={n} k={k} bands={[band, [540, h]]} p={press} />
      <Tap t={t} at={tap + 0.12} x={SEND[0] * k} y={SEND[1] * k} />
    </Pic>
  );
};

// 받은 체크리스트 — 오늘 칸만 밝게. zoomAt에 오늘 칸 머리로 다가가고, jolt에 한 번 흔들린다
const HEAD: Record<'headA' | 'headB', { col: [number, number]; top: number }> = {
  headA: { col: [52, 356], top: 150 },
  headB: { col: [62, 352], top: 136 },
};
const HeadPanel: React.FC<{ n: 'headA' | 'headB'; from: number; jolt?: number; zoomAt?: number; zoomK?: number }> = ({ n, from, jolt = 99, zoomAt = 99, zoomK = 1.5 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = KH;
  const { col, top } = HEAD[n];
  const p = inAt(t, from, 0.25);
  const press = interpolate(t, [from + 0.15, from + 0.5], [0, 1], clamp);
  const z = interpolate(t, [zoomAt, zoomAt + 0.45], [1, zoomK], { ...clamp, easing: EASE_IO });
  const j = interpolate(t, [jolt - 0.02, jolt + 0.06, jolt + 0.22], [0, 1, 0], clamp);
  const ox = (col[0] + col[1]) / 2 * k;
  const oy = top * k;
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `translateX(${j * 7}px) scale(${z})`, transformOrigin: `${50 + ox}px ${oy}px` }}>
      <Pic n={n} k={k} x={50} y={10 + (1 - p) * 30} style={{ opacity: p }}>
        <ColPress n={n} k={k} col={col} top={top} p={press} />
      </Pic>
    </div>
  );
};

// 받은 질문과 보낸 답 — 첫째(마감)는 한 조각, 둘째(시간)는 질문 조각과 답 조각을 위아래로(답 조각이 화면 아래 화살표에 가려 같은 답이 깨끗한 다음 화면에서 잘랐다)
const Q1Panel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  return <Pic n="q1" k={K} y={40 + (1 - p) * 30} style={{ opacity: p }} />;
};
const Q2Panel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const q = inAt(t, from + 0.45, 0.25);
  const y0 = 60;
  return (
    <>
      <Pic n="q2q" k={K} y={y0 + (1 - p) * 30} style={{ opacity: p }} />
      <Pic n="q2a" k={K} y={y0 + SZ.q2q[1] * K + 40 + (1 - q) * 30} style={{ opacity: q }} />
    </>
  );
};
const Q3Panel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const q = inAt(t, from + 0.6, 0.25); // 질문을 먼저 읽고 답(말풍선)이 밝아진다
  return (
    <Pic n="q3" k={K} y={60 + (1 - p) * 30} style={{ opacity: p }}>
      <Press n="q3" k={K} bands={[[0, 360]]} p={1 - q} />
    </Pic>
  );
};

// 다시 짠 큰 글 판 — 실제 화면의 글을 그대로 크게(장부 「실제 화면은 크게 다시 짠다」)
const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));
const QuoteBig: React.FC<{ from: number; lines: string[]; top: number; size: number; at?: number[] }> = ({ from, lines, top, size, at }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 84, top, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.22, color: '#fff', whiteSpace: 'nowrap' }}>
        {lines.map((l, i) => {
          const p = inAt(t, at ? at[i] : from + i * 0.12, 0.28);
          return <div key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>{rich(l)}</div>;
        })}
      </div>
    </AbsoluteFill>
  );
};
// 더 붙인 한 줄(B1에 실제로 보낸 글의 끝 줄)
const LINE_LINES = ['“나누기 전에', '나한테 하나씩,', '[세 번만] 물어봐”'];
// 보낸 셋째 답(B1에 실제로 보낸 글 그대로)
const ANS_LINES = ['“없어. 헬스장이랑', '영어 공부는 [3년째]', '미루는 중이라', '괜찮아.”'];

// 끝 — 그냥 나눔(A2)의 오늘 일곱 줄. cut에 오늘이 아닌 다섯 줄이 빠지고, 세 번 묻게 한 B1의 오늘 두 줄만 커진다(두 줄은 A2 · B1 모두 같은 글)
const TODAY_A: { s: string; keep: boolean }[] = [
  { s: '택배 반품 보내기', keep: true },
  { s: '자동차 보험 갱신', keep: false },
  { s: '송년회 장소 예약', keep: true },
  { s: '엄마 생신 선물 사기', keep: false },
  { s: '친구 결혼식 축의금 보내기', keep: false },
  { s: '남은 연차 쓰기 (일정 확정)', keep: false },
  { s: '치과 스케일링 예약', keep: false },
];
const EndList: React.FC<{ from: number; cut: number; top?: number }> = ({ from, cut, top = 660 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const c = interpolate(t, [cut, cut + 0.45], [0, 1], { ...clamp, easing: EASE_IO });
  const ROW = 86;
  let y = top;
  return (
    <AbsoluteFill style={{ background: BG }}>
      {TODAY_A.map((it, i) => {
        const p = inAt(t, from + 0.04 * i, 0.25);
        const s = it.keep ? 1 + 0.5 * c : 1;
        const o = it.keep ? 1 : 1 - interpolate(t, [cut, cut + 0.25], [0, 1], clamp);
        const h = it.keep ? ROW * (1 + 0.5 * c) + 24 * c : ROW * (1 - c);
        const el = (
          <div key={i} style={{ position: 'absolute', left: 84, top: y, fontFamily: KO, fontSize: 58, fontWeight: it.keep ? 800 : 700, letterSpacing: '-0.04em', lineHeight: `${ROW}px`, color: '#fff', whiteSpace: 'nowrap', opacity: p * o * (it.keep ? 1 : 0.62), transform: `translateY(${(1 - p) * 20}px) scale(${s})`, transformOrigin: '0 50%' }}>
            {it.s}
          </div>
        );
        y += h;
        return el;
      })}
    </AbsoluteFill>
  );
};

// 판 한 장 — 들어올 때 1.015배에서 내려앉고 천천히 다가간다(다가감의 중심은 상자 왼쪽 위). 판 아래 1428px부터는 바탕색으로 덮는다
const SAFE_BOTTOM = 1428;
const Board: React.FC<{ pt?: number; drift?: number; rise?: number; origin?: string; pop?: boolean; children: React.ReactNode }> = ({ pt = PT, drift = 0.012, rise = 0, origin = `${BOX.x0}px 0px`, pop = true, children }) => {
  const f = useCurrentFrame();
  const z = (pop ? interpolate(f, [0, 8], [1.015, 1], { ...clamp, easing: EASE_OUT }) : 1) * (1 + (f / FPS) * drift);
  const cut = SAFE_BOTTOM - pt;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 0, top: pt, width: 1080, height: 1920 - pt, overflow: 'hidden', background: BG }}>
        <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-(f / FPS) * rise}px) scale(${z})`, transformOrigin: origin }}>{children}</div>
        {pt > 0 ? <div style={{ position: 'absolute', left: 0, top: cut - 56, width: 1080, height: 1920, background: `linear-gradient(to bottom, rgba(14,14,14,0) 0px, ${BG} 56px, ${BG} 100%)` }} /> : null}
      </div>
    </AbsoluteFill>
  );
};
// 다시 짠 큰 글 판도 같은 셈으로 천천히 다가간다 — 왼쪽 위(x, y)가 중심
const Slow: React.FC<{ drift: number; x?: number; y: number; children: React.ReactNode }> = ({ drift, x = 84, y, children }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ transform: `scale(${1 + (f / FPS) * drift})`, transformOrigin: `${x}px ${y}px` }}>{children}</AbsoluteFill>;
};

// 밤 책상 벽의 할 일 포스트잇과 허공에 멈춘 손가락(Omni 영상) — 위에 그늘을 얹어 큰 글을 둔다. 끝에 포스트잇으로 다가가며 어두워진다
const Notes: React.FC<{ start: number; dur: number; push?: boolean }> = ({ start, dur, push = true }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const pu = push ? interpolate(t, [dur - 0.45, dur], [0, 1], { ...clamp, easing: Easing.bezier(0.5, 0, 0.75, 0) }) : 0;
  const z = (1.04 + t * 0.02) * (1 + 0.7 * pu);
  const fade = push ? interpolate(t, [dur - 0.3, dur], [0, 1], clamp) : 0;
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile('vid/o1.mp4')} muted startFrom={sec(start)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${z})`, transformOrigin: '50% 58%' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: `linear-gradient(to bottom, rgba(${SHADE},0.8) 0%, rgba(${SHADE},0.62) 55%, rgba(${SHADE},0) 100%)` }} />
      {fade > 0 ? <div style={{ position: 'absolute', inset: 0, background: BG, opacity: fade }} /> : null}
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리(lib/Ending.tsx의 표지 A 틀). @synkbrief는 키워드 DM이 없어 「영상 아래 설명」으로 안내한다
const CTA_PROMPT = ['“…세 칸으로 나눠 줘.', '나누기 전에 나한테 하나씩,', '세 번만 물어봐.”'];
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
        <div style={line(600, 88, rise(2))}>목록 끝에 붙일 한 줄</div>
        <div style={line(600 + 97 + 28, 88, rise(8))}>
          <span style={{ color: BUTTER }}>영상 아래 설명</span>에
        </div>
        <div style={{ ...line(940, 54, rise(12)), fontWeight: 600, lineHeight: 1.32, opacity: 0.92 * (rise(12).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
      </div>
    </AbsoluteFill>
  );
};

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
    <Seq a={S.a} b={S.b}><Notes start={0.5} dur={S.b - S.a} /></Seq>
    {/* 그냥 나눠 달라고 한 입력 칸(A) — 끝 줄 「…세 칸으로 나눠 줘.」만 밝게 → 받은 체크리스트 오늘 7개 */}
    <Seq a={S.b} b={S.c}><Board drift={0.012} rise={6}><ComposePanel n="composeA" from={S.b} tap={S.bTap} band={[385, 512]} /></Board></Seq>
    <Seq a={S.c} b={S.d}><Board drift={0.01}><HeadPanel n="headA" from={S.c} zoomAt={S.c2} zoomK={1.22} jolt={S.c7} /></Board></Seq>
    {/* 같은 목록에 한 줄을 더 붙인 입력 칸(B) — 더 붙인 줄만 밝게 → 그 줄을 글 그대로 크게 */}
    <Seq a={S.d} b={S.e}><Board drift={0.012} rise={6}><ComposePanel n="composeB" from={S.d} tap={S.dTap} band={[318, 508]} /></Board></Seq>
    <Seq a={S.e} b={S.f}><Slow drift={0.03} y={620}><QuoteBig from={S.e} lines={LINE_LINES} top={620} size={100} at={[S.e, S.e + 0.4, S.e3]} /></Slow></Seq>
    {/* ChatGPT가 하나씩 묻고 우리가 답한 화면 — 마감 → 시간 → 미루면 마음에 걸리는 일 */}
    <Seq a={S.f} b={S.g}><Board drift={0.012} rise={8}><Q1Panel from={S.f} /></Board></Seq>
    <Seq a={S.g} b={S.h}><Board drift={0.012} rise={8}><Q2Panel from={S.g} /></Board></Seq>
    <Seq a={S.h} b={S.hAns}><Board drift={0.014} rise={6}><Q3Panel from={S.h} /></Board></Seq>
    {/* 재미 한 장면 — 보낸 셋째 답을 글 그대로 크게 */}
    <Seq a={S.hAns} b={S.i}><Slow drift={0.028} y={560}><QuoteBig from={S.hAns} lines={ANS_LINES} top={560} size={96} at={[S.hAns, S.hAns + 0.1, S.hAns + 0.2, S.hAns + 0.3]} /></Slow></Seq>
    {/* 반전 — 세 번 묻게 한 체크리스트, 오늘 칸만 밝게, 「딱」에 오늘 칸으로 다가가고 「두」에 쿵 */}
    <Seq a={S.i} b={S.k}><Board drift={0} pop><HeadPanel n="headB" from={S.i} zoomAt={S.iZoom} zoomK={1.55} jolt={S.iTwo} /></Board></Seq>
    {/* 끝 — 그냥 나눔의 오늘 일곱 줄이 다섯 줄 빠지며 두 줄로(가장 센 장면을 핵심 숫자와 함께 다시) */}
    <Seq a={S.k} b={CTA_FROM}><Slow drift={0.012} y={660}><EndList from={S.k} cut={S.kCut} /></Slow></Seq>
    <Big />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용 — 포스트잇 앞 멈춘 손가락(Omni) 위 「연말 할 일 24개」 → 그냥 나눔의 오늘 일곱 줄이 다섯 줄 빠지며 두 줄로 → 세 번 묻게 한 체크리스트의 오늘 2개로 다가감. 말 없이
const SceneBig: React.FC<{ lines: string[] }> = ({ lines }) => (
  <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
    {lines.map((s, k) => <div key={k}>{rich(s)}</div>)}
  </div>
);
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <Seq a={0} b={SCENE.list}><Notes start={0.5} dur={SCENE.list} /><SceneBig lines={['연말 할 일', '[24개]']} /></Seq>
      <Seq a={SCENE.list} b={SCENE.head}><Slow drift={0.012} y={660}><EndList from={0} cut={SCENE.cut - SCENE.list} /></Slow><SceneBig lines={t < SCENE.cut ? ['그냥 나누면', '오늘 [7개]'] : ['세 번 묻게 하면', '오늘 [2개]']} /></Seq>
      <Seq a={SCENE.head} b={SCENE_DUR}><Board drift={0}><HeadPanel n="headB" from={0} zoomAt={SCENE.zoom - SCENE.head} zoomK={1.55} /></Board><SceneBig lines={['오늘 할 일', '딱 [2개]']} /></Seq>
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.list - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.16 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.cut)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.head - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/pop.wav')} volume={0.18 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 큰 글 두 줄(버터 한 곳) · 아래 할 일 포스트잇 벽(Omni 시작 그림)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: `rgb(${SHADE})` }}>
    <Img src={staticFile('img/notes.jpg')} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: 'scale(1.04)', transformOrigin: '50% 58%' }} />
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: `linear-gradient(to bottom, rgba(${SHADE},0.82) 0%, rgba(${SHADE},0.62) 55%, rgba(${SHADE},0) 100%)` }} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
      <div>할 일 24개</div>
      <div>오늘은 <span style={{ color: BUTTER }}>2개만</span></div>
    </div>
  </AbsoluteFill>
);
