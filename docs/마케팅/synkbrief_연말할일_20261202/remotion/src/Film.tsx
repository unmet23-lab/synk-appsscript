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
const BUTTER = '#F5C445';
const SHOT_O = 'o1'; // 첫 칸 · 재미 장면 · 끝 장면 — 두 판 가운데 고른 것(기획.md 「Omni」)
const SHOT_D = 'd2';
const SHOT_K = 'k1';
const DUST_START = 0.4;
const SHOT_C = 'c1';
const X = 84;
const PT = 600; // 판 윗변 — 큰 글 두 줄(332~560) 아래
const TEXT_TOP = 332;
const MASTER = 0.8;
const BOX = { x0: 82, x1: 902, h: 808 }; // 판 안에서 글이 든 조각을 두는 상자(화면 600~1408)
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
const DIM = 'rgba(14,14,14,0.7)'; // 짚는 줄 밖을 누르는 어둠(ChatGPT 바탕색)
const CARD = 'rgb(33,33,33)'; // 입력 칸 바탕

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
const ColPress: React.FC<{ n: string; k: number; col: [number, number]; top: number; p: number; dim?: string }> = ({ n, k, col, top, p, dim = DIM }) => {
  if (p <= 0) return null;
  const [w, h] = SZ[n];
  return (
    <>
      <div style={{ position: 'absolute', left: 0, top: top * k, width: col[0] * k, height: (h - top) * k, background: dim, opacity: p }} />
      <div style={{ position: 'absolute', left: col[1] * k, top: top * k, width: (w - col[1]) * k, height: (h - top) * k, background: dim, opacity: p }} />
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
const ComposePanel: React.FC<{ n: 'composeA' | 'composeB'; from: number; tap: number; band: [number, number]; scrollAt?: number }> = ({ n, from, tap, band, scrollAt }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const [, h] = SZ[n];
  const k = KC;
  const s0 = scrollAt ?? from;
  const press = scrollAt === undefined ? interpolate(t, [from, from + 0.35], [0.5, 1], clamp) : interpolate(t, [s0 + 0.35, s0 + 0.7], [0, 1], clamp);
  // 목록 맨 위 화면에서 맨 아래 화면으로 — 글 칸(위 530px) 안에서만 밀려 올라간다
  const sc = scrollAt === undefined ? 1 : interpolate(t, [s0, s0 + 0.42], [0, 1], { ...clamp, easing: EASE_IO });
  const textH = 530 * k;
  return (
    <Pic n={n} k={k} x={40} y={34}>
      {sc < 1 ? (
        <div style={{ position: 'absolute', left: 0, top: 0, width: SZ[n][0] * k, height: textH, overflow: 'hidden', background: CARD }}>
          <Img src={img('composeATop')} style={{ position: 'absolute', left: 0, top: -sc * textH, width: SZ[n][0] * k, height: h * k, clipPath: `inset(0 0 ${h * k - textH}px 0)` }} />
          <Img src={img(n)} style={{ position: 'absolute', left: 0, top: (1 - sc) * textH, width: SZ[n][0] * k, height: h * k, clipPath: `inset(0 0 ${h * k - textH}px 0)` }} />
        </div>
      ) : null}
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
const HeadPanel: React.FC<{ n: 'headA' | 'headB'; from: number; jolt?: number; zoomAt?: number; zoomK?: number; panAt?: number; panY?: number; z0?: number; y0?: number; only?: boolean }> = ({ only = false, n, from, jolt = 99, zoomAt = 99, zoomK = 1.5, panAt = 99, panY = 0, z0 = 1, y0 = 0 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = KH;
  const { col, top } = HEAD[n];
  const p = inAt(t, from, 0.25);
  const press = only ? 1 : interpolate(t, [from + 0.05, from + 0.3], [0, 1], clamp); // only = 오늘 칸만 남기고 옆 칸은 처음부터 거의 검게
  const z = interpolate(t, [zoomAt, zoomAt + 0.45], [z0, zoomK], { ...clamp, easing: EASE_IO });
  const j = interpolate(t, [jolt - 0.02, jolt + 0.06, jolt + 0.22], [0, 1, 0], clamp);
  const ox = (col[0] + col[1]) / 2 * k;
  const oy = top * k;
  const pan = interpolate(t, [panAt, panAt + 0.45], [-y0, -panY], { ...clamp, easing: EASE_IO });
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `translate(${j * 7}px, ${pan}px) scale(${z})`, transformOrigin: `${50 + ox}px ${oy}px` }}>
      <Pic n={n} k={k} x={50} y={10 + (1 - p) * 220} style={{ opacity: p }}>
        <ColPress n={n} k={k} col={col} top={only ? 0 : top} p={press} dim={only ? 'rgba(14,14,14,0.97)' : DIM} />
      </Pic>
    </div>
  );
};

// 받은 질문과 보낸 답 — 질문(글 두 줄)과 보낸 답(말풍선)을 실제 화면에서 따로 잘라 크게 놓는다. 질문을 먼저 읽고 답이 뜬다
const KQ = (BOX.x1 - BOX.x0) / 1015;
const KA = (BOX.x1 - BOX.x0) / 706; // 답 말풍선을 상자 폭에
const QA: React.FC<{ q: string; a: string; from: number; ansAt: number; hiAt?: number; band?: [number, number] }> = ({ q, a, from, ansAt, hiAt = 99, band }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.2);
  const r = inAt(t, ansAt, 0.2);
  const hi = interpolate(t, [hiAt, hiAt + 0.25], [0, 1], clamp);
  return (
    <>
      <Pic n={q} k={KQ} x={BOX.x0 - 8} y={44 + (1 - p) * 30} style={{ opacity: p * (1 - 0.5 * hi) }} />
      <Pic n={a} k={KA} y={44 + SZ[q][1] * KQ + 36 + (1 - r) * 40} style={{ opacity: r }}>
        {band ? <Press n={a} k={KA} bands={[band]} p={hi} /> : null}
      </Pic>
    </>
  );
};

// 다시 짠 큰 글 판 — 실제 화면의 글을 그대로 크게(장부 「실제 화면은 크게 다시 짠다」)
const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));
const QuoteBig: React.FC<{ from: number; lines: string[]; top: number; size: number; at?: number[] }> = ({ from, lines, top, size, at }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  return (
    <AbsoluteFill>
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

// Omni 영상 한 칸 — 위에 그늘을 얹어 큰 글을 둔다. z0에서 z1로 천천히 다가가고, pushAt에 한 번에 크게 잘라 들어간다
const Shot: React.FC<{ src: string; start?: number; from: number; dur: number; z0?: number; z1?: number; origin?: string; pushAt?: number; pushK?: number; shade?: number; joltAt?: number; rate?: number; pushY?: number }> = ({ src, start = 0, rate = 1, pushY = 0, from, dur, z0 = 1.02, z1 = 1.05, origin = '50% 58%', pushAt = 99, pushK = 1.3, shade = 760, joltAt = 99 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z = interpolate(f, [0, sec(dur)], [z0, z1], clamp) * (t >= pushAt ? pushK + (t - pushAt) * 0.05 : 1);
  const j = interpolate(t, [joltAt - 0.02, joltAt + 0.05, joltAt + 0.2], [0, 1, 0], clamp);
  const dy = t >= pushAt ? pushY : 0;
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile(`vid/${src}.mp4`)} muted startFrom={sec(start)} playbackRate={rate} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `translateY(${j * 6 + dy}px) scale(${z})`, transformOrigin: origin }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: shade, background: `linear-gradient(to bottom, rgba(${SHADE},0.78) 0%, rgba(${SHADE},0.55) 60%, rgba(${SHADE},0) 100%)` }} />
    </AbsoluteFill>
  );
};
// 보낸 셋째 답을 글 그대로 크게 — 먼지 낀 「헬스장」 쪽지 영상 위쪽
const AnsTop: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  return (
    <div style={{ position: 'absolute', left: X, top: 306, fontFamily: KO, fontSize: 88, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.18, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
      {ANS_LINES.map((l, i) => {
        const p = i === 0 ? 1 : inAt(t, from + i * 0.12, 0.28);
        return <div key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>{rich(l)}</div>;
      })}
    </div>
  );
};

// 흐린 밤 책상 — 첫 칸과 같은 벽(Omni 시작 그림)을 흐리고 어둡게 깔아 화면마다 한 자리에서 일어나는 일로 잇는다
const BLUR = 22;
const Backdrop: React.FC<{ bg?: 'notes' | 'seven' }> = ({ bg = 'notes' }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <Img src={staticFile(`img/${bg}.jpg`)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', filter: `blur(${BLUR}px) brightness(${bg === 'seven' ? 0.62 : 0.5})`, transform: `scale(${1.16 + (f / FPS) * 0.012})`, transformOrigin: '50% 70%' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 900, background: `linear-gradient(to bottom, rgba(${SHADE},0.72) 0%, rgba(${SHADE},0.5) 65%, rgba(${SHADE},0) 100%)` }} />
    </AbsoluteFill>
  );
};
// 판 한 장 — 흐린 밤 책상 위에 놓인 휴대폰 화면. 들어올 때 1.03배에서 내려앉고 안의 화면이 천천히 다가간다. ph = 화면 높이
const SAFE_BOTTOM = 1428;
const PX = 24;
const Board: React.FC<{ pt?: number; ph?: number; drift?: number; rise?: number; origin?: string; fade?: number; bg?: 'notes' | 'seven'; children: React.ReactNode }> = ({ bg = 'notes', pt = PT, ph = SAFE_BOTTOM - PT, fade = 64, drift = 0.012, rise = 0, origin = `${BOX.x0}px 0px`, children }) => {
  const f = useCurrentFrame();
  const pop = interpolate(f, [0, 8], [1.03, 1], { ...clamp, easing: EASE_OUT });
  const z = 1 + (f / FPS) * drift;
  return (
    <AbsoluteFill>
      <Backdrop bg={bg} />
      <div style={{ position: 'absolute', left: PX, top: pt, width: 1080 - PX * 2, height: ph, borderRadius: 46, overflow: 'hidden', background: BG, boxShadow: '0 24px 70px rgba(0,0,0,0.55), 0 0 0 2px rgba(255,255,255,0.09)', transform: `scale(${pop})`, transformOrigin: '50% 40%' }}>
        <div style={{ position: 'absolute', left: -PX, top: 0, width: 1080, height: 1920 - pt }}>
          <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-(f / FPS) * rise}px) scale(${z})`, transformOrigin: origin }}>{children}</div>
          <div style={{ position: 'absolute', left: 0, top: ph - fade - 4, width: 1080, height: fade + 4, background: `linear-gradient(to bottom, rgba(14,14,14,0) 0px, ${BG} ${fade}px)` }} />
        </div>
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
  const z = (1.2 + t * 0.012) * (1 + 0.08 * pu);
  const fade = push ? interpolate(t, [dur - 0.34, dur], [0, 1], clamp) : 0; // 흐려지고 어두워져 다음 칸의 흐린 바탕(Backdrop)으로 이어진다
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile(`vid/${SHOT_O}.mp4`)} muted startFrom={sec(start)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `translate(-80px, 90px) scale(${z})`, transformOrigin: '50% 38%', filter: fade > 0 ? `blur(${BLUR * fade}px) brightness(${1 - 0.5 * fade})` : undefined }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: `linear-gradient(to bottom, rgba(${SHADE},0.42) 0%, rgba(${SHADE},0.3) 60%, rgba(${SHADE},0) 100%)` }} />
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
    <Seq a={S.b} b={S.c}><Board ph={700} drift={0.012} rise={4}><ComposePanel n="composeA" from={S.b} tap={S.bTap} band={[385, 512]} scrollAt={S.bScroll} /></Board></Seq>
    <Seq a={S.c} b={S.cw}><Board drift={0.01} ph={790} fade={14}><HeadPanel n="headA" from={S.c} zoomAt={S.c + 0.25} zoomK={1.12} /></Board></Seq>
    {/* 「일곱 개」 — 오늘 일곱 일을 벽의 쪽지 일곱 장으로(끝에서 다섯 장이 떨어지는 그 벽의 첫 모습) */}
    <Seq a={S.cw} b={S.d}><Shot src={SHOT_K} start={0} from={S.cw} dur={S.d - S.cw} z0={1.14} z1={1.08} origin="50% 45%" joltAt={S.c7} /></Seq>
    {/* 같은 목록에 한 줄을 더 붙인 입력 칸(B) — 더 붙인 줄만 밝게 → 그 줄을 글 그대로 크게 */}
    <Seq a={S.d} b={S.e}><Board ph={700} drift={0.012} rise={4}><ComposePanel n="composeB" from={S.d} tap={S.dTap} band={[318, 508]} /></Board></Seq>
    <Seq a={S.e} b={S.f}><Backdrop /><Slow drift={0.03} y={620}><QuoteBig from={S.e} lines={LINE_LINES} top={620} size={100} at={[S.e, S.e + 0.4, S.e3]} /></Slow></Seq>
    {/* ChatGPT가 하나씩 묻고 우리가 답한 화면 — 마감 → 시간 → 미루면 마음에 걸리는 일 */}
    <Seq a={S.f} b={S.g}><Board ph={780} drift={0.012} rise={4}><QA q="q1q" a="q1a" from={S.f} ansAt={S.f + 0.3} hiAt={S.f2} band={[20, 152]} /></Board></Seq>
    <Seq a={S.g} b={S.h}><Board ph={640} drift={0.012} rise={4}><QA q="q2q" a="q2a" from={S.g} ansAt={S.g + 0.15} hiAt={S.g3} band={[16, 92]} /></Board></Seq>
    <Seq a={S.h} b={S.hDust}><Board ph={570} drift={0.014} rise={4}><QA q="q3q" a="q3a" from={S.h} ansAt={S.h + 0.55} /></Board></Seq>
    {/* 재미 한 장면 — 먼지와 거미줄이 낀 「헬스장」 쪽지(Omni) 위에 보낸 셋째 답을 글 그대로 크게 */}
    <Seq a={S.hDust} b={S.i}><Shot src={SHOT_D} rate={0.9} start={DUST_START} from={S.hDust} dur={S.i - S.hDust} z0={1.09} z1={1.13} origin="50% 0%" /></Seq>
    <Seq a={S.hAns} b={S.i}><AnsTop from={S.hAns} /></Seq>
    {/* 반전 — 세 번 묻게 한 체크리스트, 오늘 칸만 밝게, 「딱」에 오늘 칸으로 다가가고 「두」에 쿵 */}
    <Seq a={S.i} b={S.k}><Board bg="seven" pt={600} drift={0} ph={822} fade={14}><HeadPanel n="headB" only from={S.i} z0={1.25} y0={205} zoomAt={S.iZoom} zoomK={1.4} panAt={S.iZoom} panY={225} jolt={S.iTwo} /></Board></Seq>
    {/* 끝 — 벽의 일곱 장(그냥 나눔의 오늘 일곱 일) 가운데 다섯 장이 떨어지고 두 장만 남는다(Omni · 가장 센 장면) */}
    <Seq a={S.k} b={CTA_FROM}><Shot src={SHOT_K} rate={1.1} start={0.1} from={S.k} dur={CTA_FROM - S.k} z0={1.06} z1={1.08} origin="50% 45%" pushAt={S.kPush} pushK={1.36} pushY={150} joltAt={S.kPush} /></Seq>
    {/* 자료 안내 — 처음에 망설이던 손이 그 한 줄을 적은 큰 쪽지를 벽에 붙인다(Omni). 글은 붙이는 글의 끝 두 문장 그대로 */}
    <Seq a={CTA_FROM} b={END_FROM}><Shot src={SHOT_C} from={CTA_FROM} dur={END_FROM - CTA_FROM} z0={1.0} z1={1.04} origin="50% 60%" /></Seq>
    <Big />
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용 — 포스트잇 앞 멈춘 손가락(Omni) → 그냥 나눔 체크리스트의 오늘 7개(실제 화면) → 벽의 일곱 장에서 다섯 장이 떨어지고 두 장만 남음(Omni). 말 없이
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
      <Seq a={0} b={SCENE.head}><Notes start={0.5} dur={SCENE.head} /><SceneBig lines={['연말 할 일', '[24개]']} /></Seq>
      <Seq a={SCENE.head} b={SCENE.wall}><Board drift={0.01} ph={790} fade={14}><HeadPanel n="headA" from={0} zoomAt={0.25} zoomK={1.12} /></Board></Seq>
      <Seq a={SCENE.wall} b={SCENE_DUR}><Shot src={SHOT_K} start={0.1} rate={1.1} from={SCENE.wall} dur={SCENE_DUR - SCENE.wall} z0={1.06} z1={1.08} origin="50% 45%" pushAt={SCENE.wall + (S.kPush - S.k)} pushK={1.36} pushY={150} joltAt={SCENE.wall + (S.kPush - S.k)} /></Seq>
      <Seq a={SCENE.head} b={SCENE_DUR}><SceneBig lines={t < SCENE.wall + 0.75 ? ['그냥 나누면', '오늘만 [7개]'] : ['세 번 묻게', '했더니 [2개]']} /></Seq>
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.head - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/pop.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.wall + (S.kLand - S.k) - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.22 * MASTER} /></Sequence>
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
