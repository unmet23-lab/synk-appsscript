// synkbrief B81 「이 앱, 내 정보를 어디로 보낼까? — 처리방침을 붙여 세 줄로」 본편 — 수요 장부 synkbrief 1의 다른 일(가입 전에 처리방침 읽기, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선 · 위 작은 출처 줄은 더하지 않는다. 짚는 줄은 그 밖을 어둡게 누른다.
// 화면은 모두 2026-12-03 ChatGPT 임시 채팅에 실제로 보내고 받은 화면과 처리방침 웹 쪽이다(앱 이름은 재료.py에서 흐리게 가림).
// 첫 칸과 재미 칸은 Omni 1.2 Flash로 구운 밤 침대 영상(영상칸/)이다. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
// 본보기: synkbrief_연말할일_20261202 Film.tsx의 판 · 큰 글 · 누름 부품(장면 코드만 가져옴).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import sizes from './sizes.json';
import { S, VO, LINES, SOUNDS, BGM, FPS, TOTAL, END_FROM, SCENE, SCENE_DUR } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.55, 0, 0.9, 0.4);
const sec = (s: number) => Math.round(s * FPS);
const SZ = sizes as unknown as Record<string, [number, number]>;
const BG = `rgb(${(SZ._bg ?? [14, 14, 14]).join(',')})`; // ChatGPT 어두운 화면 바탕
const SHADE = '10,10,10';
const BUTTER = '#F5C445';
const SHOT_O = 'o2'; // 첫 칸 — 두 판 가운데 고른 것(기획.md 「Omni」)
const SHOT_S = 's2'; // 재미 칸
const X = 84;
const PT = 600; // 판 윗변 — 큰 글 두 줄(332~560) 아래
const TEXT_TOP = 332;
const MASTER = 0.8;
const BOX = { x0: 82, x1: 902 }; // 판 안에서 글이 든 조각을 두는 폭(안전선)
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
const DIM = 'rgba(14,14,14,0.84)'; // 짚는 줄 밖을 누르는 어둠(ChatGPT 바탕색)
const DIM_W = 'rgba(255,255,255,0.78)'; // 흰 웹 쪽에서 짚는 줄 밖을 누르는 흰 막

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
  return (
    <>
      {cuts.map(([a, b], i) => (
        <div key={i} style={{ position: 'absolute', left: 0, top: a * k, width: w * k, height: (b - a) * k, background: dim, opacity: p }} />
      ))}
    </>
  );
};

// 누른 자리 — 화면 녹화의 「누른 곳 보이기」처럼 흰 둥근 빛이 한 번 퍼진다
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const p = interpolate(t, [at - 0.25, at, at + 0.5], [0, 0.35, 1], clamp);
  if (p <= 0 || p >= 1) return null;
  const r = 62 + 50 * p;
  const a = p < 0.35 ? p / 0.35 : (1 - p) / 0.65;
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.42 * a})`, border: `4px solid rgba(255,255,255,${0.85 * a})` }} />;
};

const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));

// Omni 영상 한 칸 — 위에 그늘을 얹어 큰 글을 둔다. z0에서 z1로 천천히 다가간다
// lift = 위로 올림(px) — Omni 그림 속 「동의하고 가입하기」 단추 글이 아래 앱 글자 자리(1428 밑)에 들지 않게(올리기 전 검사)
const Shot: React.FC<{ src: string; start?: number; rate?: number; from: number; dur: number; z0?: number; z1?: number; origin?: string; shade?: number; lift?: number }> = ({ src, start = 0, rate = 1, from, dur, z0 = 1.0, z1 = 1.04, origin = '50% 60%', shade = 780, lift = 140 }) => {
  const f = useCurrentFrame();
  const z = interpolate(f, [0, sec(dur)], [z0, z1], clamp);
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile(`vid/${src}.mp4`)} muted startFrom={sec(start)} playbackRate={rate} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `translateY(${-lift}px) scale(${z})`, transformOrigin: origin }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: shade, background: `linear-gradient(to bottom, rgba(${SHADE},0.6) 0%, rgba(${SHADE},0.4) 60%, rgba(${SHADE},0) 100%)` }} />
    </AbsoluteFill>
  );
};

// 어두운 밤 방 — 첫 칸의 침대 머리맡 등 불빛만 남긴 바탕(흐린 사진을 깔면 손 · 휴대폰 윤곽이 비쳐 첫 컷 검사가 짚었다, 12-03 v1)
const Backdrop: React.FC = () => {
  const f = useCurrentFrame();
  const d = (f / FPS) * 6;
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 760px 620px at ${-60 + d}px 1080px, rgba(214,140,70,0.30) 0%, rgba(120,72,36,0.16) 45%, rgba(10,10,10,0) 100%)` }} />
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 900px 700px at ${760 - d}px 1500px, rgba(150,160,175,0.07) 0%, rgba(10,10,10,0) 100%)` }} />
    </AbsoluteFill>
  );
};
// 판 한 장 — 흐린 밤 침대 위에 놓인 휴대폰 화면. 들어올 때 1.03배에서 내려앉고 안의 화면이 천천히 다가간다. ph = 화면 높이
const SAFE_BOTTOM = 1428;
const PX = 24;
const Board: React.FC<{ pt?: number; ph?: number; drift?: number; rise?: number; origin?: string; fade?: number; light?: boolean; children: React.ReactNode }> = ({ pt = PT, ph = SAFE_BOTTOM - PT, fade = 48, drift = 0.012, rise = 0, origin = '540px 0px', light = false, children }) => {
  const f = useCurrentFrame();
  const pop = interpolate(f, [0, 8], [1.03, 1], { ...clamp, easing: EASE_OUT });
  const z = 1 + (f / FPS) * drift;
  const base = light ? '#ffffff' : BG;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: 'absolute', left: PX, top: pt, width: 1080 - PX * 2, height: ph, borderRadius: 46, overflow: 'hidden', background: base, boxShadow: '0 24px 70px rgba(0,0,0,0.55), 0 0 0 2px rgba(255,255,255,0.09)', transform: `scale(${pop})`, transformOrigin: '50% 40%' }}>
        <div style={{ position: 'absolute', left: -PX, top: 0, width: 1080, height: 1920 - pt }}>
          <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-(f / FPS) * rise}px) scale(${z})`, transformOrigin: origin }}>{children}</div>
          {fade > 0 ? <div style={{ position: 'absolute', left: 0, top: ph - fade - 4, width: 1080, height: fade + 4, background: `linear-gradient(to bottom, ${light ? 'rgba(255,255,255,0)' : 'rgba(14,14,14,0)'} 0px, ${base} ${fade}px)` }} /> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// 입력 칸 — 처리방침을 붙이면 첨부 칸이 되고(composeChip), 그 아래에 한 줄을 쳐 둔다(composeLine — 그 줄만 밝게, tap에 보내기)
const KC = 0.86; // 입력 칸 — 글 오른쪽 끝(원본 x 985)이 안전선 920 안에 들게(왼쪽 44, 올리기 전 검사 「오른쪽 단추 자리」)
const SEND: [number, number] = [970, 525]; // composeLine 안 보내기 단추 가운데(원본 px)
const Compose: React.FC<{ n: 'composeChip' | 'composeLine'; from: number; tap?: number; band?: [number, number]; pasteAt?: number }> = ({ n, from, tap = 99, band, pasteAt }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const press = band ? interpolate(t, [from + 0.15, from + 0.45], [0, 1], clamp) : 0;
  return (
    <Pic n={n} k={KC} x={44} y={34}>
      {pasteAt !== undefined && t < pasteAt ? <Img src={img('composeEmpty')} style={{ position: 'absolute', left: 0, top: 0, width: SZ[n][0] * KC, height: SZ[n][1] * KC }} /> : null}
      {pasteAt !== undefined ? <Tap t={t} at={pasteAt - 0.05} x={300} y={240 * KC} /> : null}
      {band ? <Press n={n} k={KC} bands={[band]} p={press} /> : null}
      <Tap t={t} at={tap + 0.12} x={SEND[0] * KC} y={SEND[1] * KC} />
    </Pic>
  );
};

// 「생각 중」 — 실제 화면에서 그 글자가 은은하게 깜빡이는 것처럼 글자 위를 바탕색으로 주기적으로 덮었다 걷는다(0.9초 주기)
const THINK_BOX = { x: 30, y: 430, w: 152, h: 50 }; // sentThink 안 원본 px
const Thinking: React.FC<{ from: number }> = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const a = 0.55 * (0.5 - 0.5 * Math.cos((t / 0.9) * Math.PI * 2));
  const k = 0.82;
  return <div style={{ position: 'absolute', left: THINK_BOX.x * k, top: THINK_BOX.y * k, width: THINK_BOX.w * k, height: THINK_BOX.h * k, background: BG, opacity: a }} />;
};

// 받은 세 줄(개관) — 처리방침이 접혀 남은 한 줄(판 가운데 FOLD_Y)에서 위아래로 펼쳐지고, dimAt부터 첫 줄만 남기고 누른다
const KA = 0.77; // 원래 폭 화면(1000) — 770px로 판 가운데(이해 시험 r1 「세 줄 글씨가 작다」로 0.74에서 키움 · 글 오른쪽 끝이 안전선 920 안)
const FOLD_Y = 414; // 판(높이 828) 가운데 — 접힘과 펼침의 줄
const ANS_ROWS = { l1: [0, 404] as [number, number], l2: [404, 780] as [number, number], l3: [780, 1120] as [number, number] };
const Answer: React.FC<{ from: number; dimAt?: number }> = ({ from, dimAt = 99 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [from, from + 0.5], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.55, 1) }); // 0.5초 동안 그 줄에서 위아래로 고르게 펼쳐진다
  const press = interpolate(t, [dimAt, dimAt + 0.25], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `scaleY(${0.012 + 0.988 * p})`, transformOrigin: `540px ${FOLD_Y}px` }}>
      <Pic n="answer" k={KA} x={540 - (SZ.answer[0] * KA) / 2} y={6}>
        <Press n="answer" k={KA} bands={[ANS_ROWS.l1]} p={press} />
      </Pic>
    </div>
  );
};

// 좁은 폭으로 찍은 한 줄(line1~3) — 글이 원래 폭의 1.6배. bands만 밝게, 누름은 p0에서 litAt에 1로
const KL = 0.84; // 980 → 823px(안전선 82~905)
// holes = 밝힌 띠 안에서도 누를 조각 [x0, y0, x1, y1](줄 끝에 걸친 다음 문장 머리 — 강조가 낱말 중간에서 끊기지 않게, 첫 컷 검사 #61)
// pushAt = 그 말(「십」 · 「앱」)에 밝힌 띠로 한 번 다가간다(이해 시험 r1 「20~24초가 같은 글 화면으로 늘어진다」)
const Line: React.FC<{ n: 'line1' | 'line2' | 'line3'; from: number; bands: [number, number][]; holes?: [number, number, number, number][]; litAt?: number; p0?: number; y?: number; pushAt?: number }> = ({ n, from, bands, holes = [], litAt, p0 = 0, y = 44, pushAt = 99 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const at = litAt ?? from + 0.15;
  const p = interpolate(t, [at, at + 0.3], [p0, 1], clamp);
  const z = interpolate(t, [pushAt, pushAt + 0.35], [1, 1.03], { ...clamp, easing: EASE_OUT });
  const cy = ((bands[0][0] + bands[0][1]) / 2) * KL;
  return (
    <Pic n={n} k={KL} x={BOX.x0} y={y} style={{ transform: `scale(${z})`, transformOrigin: `${(SZ[n][0] * KL) / 2}px ${cy}px` }}>
      <Press n={n} k={KL} bands={bands} p={p} />
      {holes.map(([x0, y0, x1, y1], i) => <div key={i} style={{ position: 'absolute', left: x0 * KL, top: y0 * KL, width: (x1 - x0) * KL, height: (y1 - y0) * KL, background: DIM, opacity: p }} />)}
    </Pic>
  );
};

// 끝없는 처리방침(실제 웹 쪽 아홉 화면을 이어 붙임) — 점점 빨라지며 올라가고, foldAt부터 0.32초 동안 위아래가 눌려 흰 한 줄로 접힌다(어두운 판 위). 앱 이름이 든 글이라 흐리게 둔다
const KP = 0.86;
const TILE_H = SZ.pol1[1] * KP;
const POL = ['pol1', 'pol2', 'pol3', 'pol4', 'pol5', 'pol6', 'pol7', 'pol8', 'pol9'];
const PolicyScroll: React.FC<{ from: number; foldAt: number; dist?: number }> = ({ from, foldAt, dist = TILE_H * 6.5 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const y = interpolate(t, [from, foldAt + 0.32], [0, dist], { ...clamp, easing: EASE_IN });
  const fold = interpolate(t, [foldAt, foldAt + 0.32], [0, 1], { ...clamp, easing: EASE_IN });
  const left = 540 - (SZ.pol1[0] * KP) / 2;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 828, overflow: 'hidden', transform: `scaleY(${1 - 0.99 * fold})`, transformOrigin: `540px ${FOLD_Y}px`, background: '#fff' }}>
      {POL.map((n, i) => (
        <Img key={n} src={img(n)} style={{ position: 'absolute', left, top: 10 + i * TILE_H - y, width: SZ.pol1[0] * KP, height: TILE_H, filter: 'blur(1.8px)' }} />
      ))}
    </div>
  );
};

// 처리방침 원문 문단 — 「당사가 대한민국(“한국”)에서 … 미국에 소재한 당사 서버에 저장되며 직접 처리됩니다.」만 밝게(앞뒤 문장은 흰 막으로 누름)
const KU = 0.76; // 글 오른쪽 끝이 안전선 920 안(올리기 전 검사 「오른쪽 단추 자리」)
const US_ROWS = { top: 138, mid: 200, bottom: 262, startX: 160, endX: 896 }; // polUS 안 원본 px(문장 첫 줄은 x 160부터, 둘째 줄은 x 896까지)
const UsSentence: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [from + 0.2, from + 0.5], [0, 1], clamp);
  const rise = (f / FPS) * 34; // 커지면 오른쪽 안전선을 넘어 위로만 천천히 오른다
  const [w, h] = SZ.polUS;
  const k = KU;
  const r = US_ROWS;
  const box = (x0: number, y0: number, x1: number, y1: number, i: number) => <div key={i} style={{ position: 'absolute', left: x0 * k, top: y0 * k, width: (x1 - x0) * k, height: (y1 - y0) * k, background: DIM_W, opacity: p }} />;
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-rise}px)` }}>
      <Pic n="polUS" k={k} x={540 - (w * k) / 2} y={150}>
        {[box(0, 0, w, r.top, 0), box(0, r.top, r.startX, r.mid, 1), box(r.endX, r.mid, w, r.bottom, 2), box(0, r.bottom, w, h, 3)]}
      </Pic>
    </div>
  );
};

// 붙이는 한 줄을 글 그대로 크게 다시 짠 판(실제로 보낸 글 — 마침표만 뺌)
const PROMPT_LINES = ['“내 정보가 어디로 가는지', '세 줄로 알려 줘', '누구에게 넘기나,', '얼마나 두나, 지우는 곳', '줄마다 원문 문장도', '붙여 줘”'];
const PromptBig: React.FC<{ from: number; top: number; size: number }> = ({ from, top, size }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  return (
    <div style={{ position: 'absolute', left: X, top, transform: `scale(${1 + (f / FPS) * 0.035})`, transformOrigin: `0px 0px`, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
      {PROMPT_LINES.map((l, i) => {
        const p = inAt(t, from + i * 0.06, 0.24);
        return <div key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 18}px)` }}>{l}</div>;
      })}
    </div>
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

// 줄 띠(좁은 폭 그림 안 원본 y)
const L1_HEAD: [number, number] = [0, 82]; // 「1. 누구에게 넘기나: 미국 서버에 저장하며,」(쉼표로 끝나는 첫 줄)
const L1_WHO: [number, number] = [0, 238]; // 첫 줄의 풀이 세 줄(…광고업체 · 판매 / 파트너 · 당국 등에 공유할 수 있음.)
const L1_WHO_HOLE: [number, number, number, number] = [786, 160, 980, 238]; // 셋째 줄 끝 「— 원」(다음 줄 「문:」으로 이어짐)은 누른다
const L2_KEEP: [number, number] = [152, 306]; // 「단, 법정 보존 기록은 3개월~10년 보관 / 가능.」
const L2_KEEP_HOLE: [number, number, number, number] = [178, 228, 980, 306]; // 넷째 줄 「가능.」 뒤 「— 원문: “이용자가 당사 서비스 해」는 누른다
const L3_WHERE: [number, number] = [0, 302]; // 「3. 어디서 지우나: (가림) 앱 → 설정 → 계정 …」과 원문 끝까지

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: `rgb(${SHADE})` }}>
    {/* 첫 칸 — 가입 화면의 깨알 같은 처리방침 아래 단추 위에서 망설이는 엄지(Omni) */}
    <Seq a={S.a} b={S.b}><Shot src={SHOT_O} start={0.3} from={S.a} dur={S.b - S.a} z0={1.0} z1={1.05} origin="50% 70%" /></Seq>
    {/* 가장 센 결과 한 줄을 먼저 — 받은 세 줄의 첫 줄(미국 서버), 「미국」에 그 줄과 원문만 남긴다 */}
    <Seq a={S.b} b={S.c}><Board ph={560} drift={0.01} rise={10} fade={0}><Line n="line1" from={S.b} bands={[L1_HEAD]} litAt={S.bUS - 0.1} /></Board></Seq>
    {/* 재미 한 장면 — 두 번 휙휙 밀어도 끝이 안 보이자 결국 단추를 누른다(Omni) */}
    <Seq a={S.c} b={S.d}><Shot src={SHOT_S} start={0.8} rate={1.0} from={S.c} dur={S.d - S.c} z0={1.1} z1={1.14} origin="50% 78%" /></Seq>
    {/* 처리방침을 통째로 붙이면 첨부 칸이 된다 → 그 아래 한 줄(그 줄만 밝게) → 보내기 */}
    <Seq a={S.d} b={S.e}><Board ph={500} drift={0.03} rise={12}><Compose n="composeChip" from={S.d} pasteAt={S.dPaste} /></Board></Seq>
    <Seq a={S.e} b={S.g}><Board ph={610} drift={0.01} rise={9}><Compose n="composeLine" from={S.e} tap={S.eTap} band={[230, 450]} /></Board></Seq>
    {/* 보낸 말풍선과 「생각 중」 */}
    <Seq a={S.g} b={S.h}><Board ph={520} drift={0.03} rise={12}><Pic n="sentThink" k={0.82} x={40} y={20}><Thinking from={S.g} /></Pic></Board></Seq>
    {/* 한 장면 — 끝없이 올라가는 처리방침(1만 5천 자) → 한 줄로 접힘 → 받은 세 줄(쿵) → 첫 줄만 남김 */}
    <Seq a={S.h} b={S.i - 0.19}><Board ph={828} drift={0} fade={0}><PolicyScroll from={S.h} foldAt={S.hFold} /></Board></Seq>
    <Seq a={S.i - 0.19} b={S.j + 0.7}><Board ph={900} drift={0.006} rise={8} fade={0}><Answer from={S.i - 0.19} dimAt={S.j} /></Board></Seq>
    {/* 줄마다 — 좁은 폭으로 찍어 글이 큰 실제 화면 */}
    <Seq a={S.j + 0.7} b={S.k}><Board ph={500} drift={0.01} rise={10} fade={0}><Line n="line1" from={S.j + 0.7} bands={[L1_WHO]} holes={[L1_WHO_HOLE]} p0={1} pushAt={S.j2} /></Board></Seq>
    <Seq a={S.k} b={S.l}><Board ph={490} drift={0.01} rise={10} fade={0}><Line n="line2" from={S.k} bands={[L2_KEEP]} holes={[L2_KEEP_HOLE]} pushAt={S.k2} /></Board></Seq>
    <Seq a={S.l} b={S.m}><Board ph={420} drift={0.01} rise={10} fade={0}><Line n="line3" from={S.l} bands={[L3_WHERE]} pushAt={S.l2} /></Board></Seq>
    {/* 원문 확인 — 처리방침 웹 쪽에서 그 문장만 밝게(가장 센 결과를 원문으로 다시) */}
    <Seq a={S.m} b={S.n}><Board light ph={720} drift={0} fade={0}><UsSentence from={S.m} /></Board></Seq>
    {/* 자료 안내 — 붙이는 한 줄을 글 그대로 크게 */}
    <Seq a={S.n} b={END_FROM}><Backdrop /><PromptBig from={S.n} top={600} size={74} /></Seq>
    <Big />
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용 v10 — 첫 프레임부터 끝없는 처리방침(실제 글)이 올라가고 위에는 가장 센 말(탈퇴해도 기록은 10년) → 흰 한 줄로 접힘 → 받은 세 줄(크게) → 둘째 줄(법정 보존 10년). 말 없이
// (v6 「결과가 늦다」 · v9 「순서가 거꾸로 · 첫 1초가 멈춰 있다 · 가장 센 말은 10년 · 카드를 크게」 — 두 심사관의 지적을 함께 반영)
const SceneBig: React.FC<{ lines: string[]; size?: number }> = ({ lines, size = 108 }) => (
  <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: size, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
    {lines.map((s, k) => <div key={k}>{rich(s)}</div>)}
  </div>
);
const KA_BIG = 0.8; // 장면 심사판의 세 줄 — 800px(안전선 140~940)
const AnswerBig: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [from, from + 0.5], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.55, 1) });
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `scaleY(${0.012 + 0.988 * p})`, transformOrigin: `540px ${FOLD_Y}px` }}>
      <Pic n="answer" k={KA_BIG} x={540 - (SZ.answer[0] * KA_BIG) / 2} y={4} />
    </div>
  );
};
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <Seq a={0} b={SCENE.three}><Board ph={828} drift={0} fade={0}><PolicyScroll from={0} foldAt={SCENE.fold} dist={TILE_H * 5.5} /></Board></Seq>
      <Seq a={SCENE.three} b={SCENE.line}><Board ph={900} drift={0.006} rise={8} fade={0}><AnswerBig from={SCENE.three} /></Board></Seq>
      <Seq a={SCENE.line} b={SCENE_DUR}><Board ph={490} drift={0.01} fade={0}><Line n="line2" from={SCENE.line} bands={[L2_KEEP]} holes={[L2_KEEP_HOLE]} /></Board></Seq>
      {t < SCENE.fold ? <SceneBig lines={['탈퇴해도 기록은', '[10년]까지']} /> : t < SCENE.three ? <SceneBig size={96} lines={['처리방침 1만 5천 자,', 'ChatGPT에 붙였더니']} /> : t < SCENE.line ? <SceneBig lines={['딱 [세 줄]']} /> : <SceneBig size={96} lines={['탈퇴해도 법으로 정한', '기록은 [10년]까지']} />}
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.fold)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.three + 0.05)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.line - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/pop.wav')} volume={0.16 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 큰 글 두 줄(버터 한 곳) · 아래 밤 침대의 가입 화면(Omni 시작 그림)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: `rgb(${SHADE})` }}>
    <Img src={staticFile('img/bed.jpg')} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: 'translateY(-170px) scale(1.04)', transformOrigin: '50% 70%' }} />
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: `linear-gradient(to bottom, rgba(${SHADE},0.82) 0%, rgba(${SHADE},0.62) 55%, rgba(${SHADE},0) 100%)` }} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}>
      <div>이 앱, 내 정보를</div>
      <div><span style={{ color: BUTTER }}>어디로</span> 보낼까?</div>
    </div>
  </AbsoluteFill>
);
