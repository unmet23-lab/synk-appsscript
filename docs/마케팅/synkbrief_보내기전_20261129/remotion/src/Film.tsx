// synkbrief B78 「보내기 전에 받는 사람이 되어 읽어 줘」 본편 — 수요 장부 synkbrief 4번(보내기 전 문자, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(말풍선 · 글쓰기 칸은 ChatGPT 화면의 것). 짚는 줄은 그 줄 밖을 어둡게 누른다.
// 화면은 모두 2026-11-29 ChatGPT 임시 채팅에 실제로 보내고 받은 한 대화(E06)다(scripts/재료.py). 보낸 문자는 우리가 꾸민 글이다(실명 · 회사 이름 없음).
// 지난 편들에서 배운 것: 글이 든 조각은 처음부터 안전선(가로 82~902 · 아래 1408) 안에 두고, 판 다가감은 작게 둔다(여행 동선 편 최종 확인 미흡 · 글자 가림).
// 첫 칸은 Omni 1.2 Flash로 구운 밤 식탁 영상(보내기 위에서 머뭇거리는 엄지, 영상칸/)이고 1.6초에 실제 입력 칸으로 넘어간다. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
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
const BG = `rgb(${(SZ._bg ?? [14, 14, 14]).join(',')})`; // ChatGPT 어두운 화면 바탕
const SHADE = '10,10,10';
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const PT = 600; // 판 윗변 — 큰 글 두 줄(332~560) 아래
const TEXT_TOP = 332;
const TAG_TOP = 278;
const MASTER = 0.8;
const BOX = { x0: 82, x1: 902, h: 808 }; // 판 안에서 글이 든 조각을 두는 상자(화면 600~1408)
const img = (n: string) => staticFile(`img/${n}.png`);
const inAt = (t: number, a: number, d = 0.22) => interpolate(t, [a - 0.02, a + d], [0, 1], { ...clamp, easing: EASE_OUT });
const DIM = 'rgba(14,14,14,0.66)'; // 짚는 줄 밖을 누르는 어둠(ChatGPT 바탕색)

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

// 누른 자리 — 화면 녹화의 「누른 곳 보이기」처럼 흰 둥근 빛이 한 번 퍼진다(빛이 결과보다 0.25초 먼저 선다)
const TAP_LEAD = 0.25;
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const p = interpolate(t, [at - TAP_LEAD, at, at + 0.5], [0, 0.35, 1], clamp);
  if (p <= 0 || p >= 1) return null;
  const r = 62 + 50 * p; // 흰 보내기 단추(반지름 약 45)보다 크게 — 첫 컷 검사 v7 「눌림이 단추에 묻혀 안 보임」
  const a = p < 0.35 ? p / 0.35 : (1 - p) / 0.65;
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${0.42 * a})`, border: `4px solid rgba(255,255,255,${0.85 * a})` }} />;
};

// ── 판의 내용(판 좌표: 0 = 판 윗변) ──
const K_FULL = (BOX.x1 - BOX.x0) / 1075; // 화면 폭 조각(1075px)을 상자 폭에
const K_ANS = (BOX.x1 - BOX.x0) / 1010; // 좌우 여백을 덜어 낸 답 조각(1010px)을 상자 폭에
const K_BUB = 0.75; // 보낸 문자 말풍선(전) · 받은 한 문장(후)을 같은 배율로 — 전후는 같은 크기, 같은 자리

// 보내기 전 — 입력 칸의 긴 문자와 보내기 단추. tap에 단추 자리에 누른 빛
// 누르기 직전 — 보내기 단추 둘레에 옅은 둥근 빛이 숨 쉬듯 머문다(장면 심사 v5 답 4 「보내기 직전의 손가락으로 시작」 — 실제 손 대신 화면 녹화의 누를 곳 표시)
const Hover: React.FC<{ t: number; from: number; tap: number; x: number; y: number }> = ({ t, from, tap, x, y }) => {
  if (t >= tap + 0.08) return null;
  const a = interpolate(t, [from, from + 0.3], [0, 1], clamp);
  const breath = 0.5 + 0.5 * Math.sin((t - from) * Math.PI * 2 * 0.9);
  const press = interpolate(t, [tap - 0.22, tap], [0, 1], { ...clamp, easing: EASE_OUT });
  const r = (58 + 8 * breath) * (1 - 0.08 * press);
  const fill = 0.1 + 0.32 * press;
  const ring = Math.min(1, 0.45 + 0.3 * breath + 0.4 * press);
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `rgba(255,255,255,${fill * a})`, border: `4px solid rgba(255,255,255,${ring * a})` }} />;
};

const ComposePanel: React.FC<{ from: number; tap: number; big?: boolean }> = ({ from, tap, big }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = big ? 1080 / SZ.compose[0] : K_FULL;
  const [w, h] = SZ.compose;
  const x = big ? (1080 - w * k) / 2 : BOX.x0;
  const y = big ? (1920 - h * k) / 2 : (BOX.h - h * k) / 2;
  const [sx, sy] = SZ._send;
  const pressed = interpolate(t, [tap - 0.05, tap + 0.1], [1, 0.92], clamp);
  // 첫 컷 검사 v4 #66 「입력 칸 여덟 줄을 2초에 다 읽을 수 없다」 — 첫 줄(「팀장님, 늦은 시간에 죄송합니다.」)과 아래 단추 줄만 밝게, 본문은 눌러 「긴 문자 덩어리」로만 보인다
  const press = interpolate(t, [from, from + 0.3], [0.85, 1], clamp);
  return (
    <Pic n="compose" k={k} x={x} y={y}>
      <Press n="compose" k={k} bands={[[0, 125], [600, SZ.compose[1]]]} p={press} />
      <div style={{ position: 'absolute', left: sx * k - 46 * k, top: sy * k - 46 * k, width: 92 * k, height: 92 * k, borderRadius: '50%', transform: `scale(${t >= tap - 0.05 && t < tap + 0.3 ? pressed : 1})` }} />
      <Hover t={t} from={from} tap={tap} x={sx * k} y={sy * k} />
      <Tap t={t} at={tap + 0.12} x={sx * k} y={sy * k} />
    </Pic>
  );
};

// 보낸 말풍선(문자 여섯 문장 + 붙인 한 줄) — 「칭찬」에 위로 올라가 붙인 한 줄이 보이고 문자 본문은 어둡게 눌린다
const K_SENT = 0.92;
const SentPanel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const [w, h] = SZ.sent;
  const askY = SZ._askY[0];
  const p = inAt(t, S.c, 0.3);
  const up = interpolate(t, [S.cAsk - 0.35, S.cAsk + 0.25], [0, 1], { ...clamp, easing: EASE_IO });
  const y0 = 30;
  const y1 = BOX.h - 24 - h * K_SENT; // 아랫변이 상자 안
  const y = y0 + (y1 - y0) * up + (1 - p) * 40;
  const press = interpolate(t, [S.cAsk, S.cAsk + 0.3], [0, 1], clamp);
  return (
    <>
      <Pic n="sent" k={K_SENT} x={BOX.x1 - w * K_SENT} y={y} style={{ opacity: p }}>
        <Press n="sent" k={K_SENT} bands={[[askY - 30, h - 20]]} p={press} />
      </Pic>
      {/* 올라간 말풍선 윗부분이 판 윗변에서 반토막 글줄로 잘려 보이지 않게, 윗변 90px을 바탕색으로 흐리게 덮는다 */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 90, background: `linear-gradient(to bottom, ${BG} 0%, ${BG} 35%, rgba(14,14,14,0) 100%)`, opacity: up }} />
    </>
  );
};

// 그림의 [a, b](원본 y) 띠만 잘라 (x, y)에 배율 k로
const Cut: React.FC<{ n: string; k: number; a: number; b: number; x?: number; y: number; style?: React.CSSProperties }> = ({ n, k, a, b, x, y, style }) => {
  const [w, h] = SZ[n];
  return (
    <div style={{ position: 'absolute', left: x ?? BOX.x0, top: y, width: w * k, height: (b - a) * k, overflow: 'hidden', ...style }}>
      <Img src={img(n)} style={{ position: 'absolute', left: 0, top: -a * k, width: w * k, height: h * k, display: 'block' }} />
    </div>
  );
};

// 보낸 문자(전) — 「죄송합니다」가 든 첫 줄과 「죄송하지만」이 든 끝 두 줄만 잘라 크게(「공손하게」).
// 이해 시험 r4 s · G 「10초 칸의 본문이 작아 못 읽음」 — 말풍선 전체(글 26px)를 줄이지 않고 두 띠를 1.1배(글 44px)로
const K_POLITE = 1.1;
const PolitePanel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const q = inAt(t, from + 0.3, 0.25);
  const A: [number, number] = [22, 112];
  const B: [number, number] = [866, 1024];
  const yA = 70;
  const yB = yA + (A[1] - A[0]) * K_POLITE + 64;
  return (
    <>
      <Cut n="before" k={K_POLITE} a={A[0]} b={A[1]} y={yA + (1 - p) * 30} style={{ opacity: p }} />
      <Cut n="before" k={K_POLITE} a={B[0]} b={B[1]} y={yB + (1 - q) * 30} style={{ opacity: q }} />
    </>
  );
};

// 받은 첫 느낌 — 실제 답의 첫 문장(「내가 팀장이라면, 처음 읽었을 때 당황스럽고 조금 부담스러울 것 같아.」)을 글 그대로 크게.
// 이해 시험 r4 s · G 「12초 칸의 본문이 작아 못 읽음」 — 답 조각은 화면 폭이라 더 키울 수 없어 WarnBig처럼 다시 짰다
const AnswerBig: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.3);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 84, top: 680, fontFamily: KO, fontSize: 76, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.22, color: '#fff', whiteSpace: 'nowrap', opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>
        <div>“처음 읽었을 때</div>
        <div>당황스럽고 조금</div>
        <div>부담스러울 것 같아”</div>
      </div>
    </AbsoluteFill>
  );
};

// 받은 답의 세 줄 — 둘째 줄(일할 맛 → 경고하거나 압박하는 느낌) 밖을 어둡게. 「경고처럼」에 한 번 더 눌러 둘째 줄만 남긴다
const WarnPanel: React.FC<{ from: number; warn?: number; big?: boolean; pressAt?: number }> = ({ from, warn = S.eWarn, big, pressAt = 0.25 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const [a, b] = SZ._warn;
  const k = big ? 1070 / SZ.ans2[0] : K_ANS;
  const h = SZ.ans2[1] * k;
  const x = big ? 5 : BOX.x0;
  const y = big ? (1920 - h) / 2 : (BOX.h - h) / 2 - 40;
  const press = interpolate(t, [from + pressAt, from + pressAt + 0.35], [0, 1], clamp);
  const jolt = interpolate(t, [warn - 0.02, warn + 0.06, warn + 0.22], [0, 1, 0], clamp);
  return (
    <Pic n="ans2" k={k} x={x} y={y + (1 - p) * 40} style={{ opacity: p, transform: `translateX(${jolt * 6}px)` }}>
      <Press n="ans2" k={k} bands={[[a - 6, b + 4]]} p={press} />
    </Pic>
  );
};

// 화살표 — SUIT의 「→」 · 「↓」는 꺾쇠처럼 그려져(첫 컷 검사 v10 「오른쪽 꺾쇠」) 받은 답의 화살표를 선으로 그린다
const Arrow: React.FC<{ size: number; dir: 'right' | 'down'; color?: string; style?: React.CSSProperties }> = ({ size, dir, color = '#fff', style }) => {
  const w = size * 0.95;
  const sw = Math.max(4, size * 0.085);
  return (
    <svg width={w} height={w} viewBox="0 0 100 100" style={{ display: 'inline-block', verticalAlign: '-0.08em', transform: dir === 'down' ? 'rotate(90deg)' : undefined, ...style }}>
      <path d="M10 50 H86 M62 24 L88 50 L62 76" fill="none" stroke={color} strokeWidth={sw * (100 / w)} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

// 받은 답의 둘째 줄을 글 그대로 크게 — 따옴표 안 굵은 글(보낸 문자의 한 문장)과 화살표 뒤 풀이. 장면 심사 v5 답 4 「문제의 한 줄만 크게」
const WarnBig: React.FC<{ from: number; at: number }> = ({ from, at }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.3);
  const q = inAt(t, at, 0.25);
  const jolt = interpolate(t, [at - 0.02, at + 0.06, at + 0.22], [0, 1, 0], clamp);
  const base: React.CSSProperties = { position: 'absolute', left: 84, fontFamily: KO, letterSpacing: '-0.04em', whiteSpace: 'nowrap', color: '#fff' };
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ ...base, top: 700, fontSize: 82, fontWeight: 800, lineHeight: 1.22, opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>
        <div>“이런 일이 또 생기면</div>
        <div>일할 맛이 안 날 것</div>
        <div>같습니다”</div>
      </div>
      <div style={{ ...base, top: 1040, fontSize: 70, fontWeight: 600, lineHeight: 1.2, opacity: q, transform: `translate(${jolt * 8}px, ${(1 - q) * 24}px)` }}>
        <Arrow size={70} dir="right" style={{ marginRight: 18 }} /><span style={{ color: BUTTER }}>경고하거나</span>
        <div>압박하는 느낌</div>
      </div>
    </AbsoluteFill>
  );
};

// 같은 대화에 이어 보낸 한 줄(실제 말풍선, 오른쪽) → 「달랬더니」에 받은 한 문장(글쓰기 칸)
const RePanel: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const kb = 1.0;
  const pb = inAt(t, from + 0.05, 0.3);
  const ko = (BOX.x1 - BOX.x0) / SZ.one[0];
  const po = inAt(t, S.fOne, 0.3);
  const bw = SZ.bub2[0] * kb;
  return (
    <>
      <Pic n="bub2" k={kb} x={BOX.x1 - bw} y={90 + (1 - pb) * 40} style={{ opacity: pb }} />
      {po > 0 ? <Pic n="one" k={ko} y={90 + SZ.bub2[1] * kb + 70 + (1 - po) * 40} style={{ opacity: po }} /> : null}
    </>
  );
};

// 전후 — 같은 배율, 같은 자리(왼쪽 위). 보낸 문자(전)가 오른쪽부터 흰 줄에 쓸려 받은 한 문장(후)으로
const WipePanel: React.FC<{ from: number; at: number; dur?: number; big?: boolean }> = ({ from, at, dur = 0.6, big }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = big ? 1.0 : K_BUB;
  const x0 = big ? (1080 - SZ.one[0] * k) / 2 : BOX.x0;
  const y0 = big ? 340 : 12;
  const bw = SZ.before[0] * k;
  const bh = SZ.before[1] * k;
  const ow = SZ.one[0] * k;
  const oh = SZ.one[1] * k;
  const R = x0 + Math.max(bw, ow);
  const d = interpolate(t, [at, at + dur], [R, x0], { ...clamp, easing: EASE_IO });
  const done = t >= at + dur;
  return (
    <>
      {!done ? <Pic n="before" k={k} x={x0} y={y0} style={{ clipPath: `inset(0 ${Math.max(0, x0 + bw - d)}px 0 0)` }} /> : null}
      {t >= at ? <Pic n="one" k={k} x={x0} y={y0} style={{ clipPath: `inset(0 0 0 ${Math.max(0, d - x0)}px)` }} /> : null}
      {t >= at && !done ? <div style={{ position: 'absolute', left: d - 4, top: y0 - 20, width: 8, height: Math.max(bh, oh) + 40, background: 'rgba(255,255,255,0.95)', boxShadow: '0 0 24px 8px rgba(255,255,255,0.45)' }} /> : null}
    </>
  );
};

// 전후에서 끝까지 한 판 — 보낸 문자(전)가 흰 줄에 쓸려 받은 한 문장(후)이 되고(같은 배율, 길이 차이), 쓸림이 끝나면
// 그 한 문장을 같은 자리에서 글 그대로 크게 바꿔 끝 안내까지 둔다. 이해 시험 r4 G 「20초 본문이 작아 못 읽음」 · h 「전후 줄의 뜻이 바로 안 잡힘」
const ONE_LINES = ['“팀장님, 오늘 회의에서 제가', '준비한 자료가 다른 분의 이름으로', '소개되어 아쉬웠는데, 앞으로는', '제 기여도 정확히 전달해 주시면', '감사하겠습니다”'];
const AfterPanel: React.FC<{ from: number; at: number }> = ({ from, at }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const dur = 0.5; // 쓸림이 끝나자마자 글로 바꿔 받은 한 문장을 읽을 시간(글자 62자 · 4.7초)을 남긴다
  // 미학 맹검(카본) 띠 3 「짧은 상자의 테두리 잔상 위에 같은 문장이 겹쳐 뜬다」 — 짧은 상자가 0.15초 서 있다가 0.12초에 다 사라진 뒤 큰 글이 뜬다
  const out = interpolate(t, [at + dur + 0.15, at + dur + 0.27], [0, 1], clamp);
  const sw = interpolate(t, [at + dur + 0.27, at + dur + 0.52], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <>
      {out < 1 ? <div style={{ position: 'absolute', inset: 0, opacity: 1 - out }}><WipePanel from={from} at={at} dur={dur} /></div> : null}
      {sw > 0 ? (
        <div style={{ position: 'absolute', left: BOX.x0, top: 70 + (1 - sw) * 20, fontFamily: KO, fontWeight: 700, fontSize: 56, letterSpacing: '-0.035em', lineHeight: 1.32, color: '#fff', whiteSpace: 'nowrap', opacity: sw }}>
          {ONE_LINES.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      ) : null}
    </>
  );
};

// 판 한 장 — 들어올 때 1.015배에서 내려앉고 천천히 다가간다(다가감의 중심은 상자 왼쪽 위 — 왼쪽 축은 그대로)
// 올리기 전 검사 r5 「거의 멈춘 시간 42%」 — 다가감(drift, 초당 배율)에 천천히 올라감(rise, 초당 px)을 더할 수 있게 했다. 값은 구간마다 글이 안전선(오른쪽 920 · 아래 1428) 안에 남는 만큼.
// 판 아래 1428px부터는 바탕색으로 덮는다(r5 「4.0초 보낸 말풍선 끝 두 줄이 1492 · 1551px」 — 올라가기 전 말풍선 아랫부분)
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
// 다시 짠 큰 글 판(AbsoluteFill)도 같은 셈으로 천천히 다가간다 — 왼쪽 위(x, y)가 중심
const Slow: React.FC<{ drift: number; x?: number; y: number; children: React.ReactNode }> = ({ drift, x = 84, y, children }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ transform: `scale(${1 + (f / FPS) * drift})`, transformOrigin: `${x}px ${y}px` }}>{children}</AbsoluteFill>;
};

// 밤 식탁, 보내기 직전에 멈춘 엄지(Omni 영상) — 손과 휴대폰이 크게 보이게 당겨 둔다. shade면 위에 그늘을 얹어 큰 글을 둔다
const Table: React.FC<{ start: number; shade?: boolean; dur: number }> = ({ start, shade, dur }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const push = interpolate(t, [dur - 0.45, dur], [0, 1], { ...clamp, easing: Easing.bezier(0.5, 0, 0.75, 0) });
  const z = (1.18 + t * 0.02) * (1 + 0.9 * push);
  const fade = interpolate(t, [dur - 0.3, dur], [0, 1], clamp); // 첫 컷 검사 v3 「어두워지는 과정이 안 보임」 — 0.16초에서 0.3초로
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile('vid/o1.mp4')} muted startFrom={sec(start)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${z})`, transformOrigin: '38% 57%' }} />
      {shade ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 760, background: `linear-gradient(to bottom, rgba(${SHADE},0.86) 0%, rgba(${SHADE},0.7) 55%, rgba(${SHADE},0) 100%)` }} /> : null}
      {fade > 0 ? <div style={{ position: 'absolute', inset: 0, background: BG, opacity: fade }} /> : null}
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리(lib/Ending.tsx의 표지 A 틀). @synkbrief는 키워드 DM이 없어 「아래 글」로 안내한다
const CTA_PROMPTS = [
  ['“칭찬 말고, 이걸 받은 사람이', '되어 첫 느낌을 말해 줘”'],
  ['“그럼 하고 싶은 말만 남기고,', '한 줄로 줄여 줘”'],
];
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
      <div style={line(600, 88, rise(2))}>보낸 두 줄은</div>
      <div style={line(600 + 97 + 28, 88, rise(8))}>
        <span style={{ color: BUTTER }}>아래 글에</span> 적어 뒀어요
      </div>
      {/* 이해 시험 r4 G · h 「『보낸 두 줄』이 무엇인지 헷갈림」 — 그 두 줄을 글 그대로 밑에 */}
      {CTA_PROMPTS.map((q, i) => (
        <div key={i} style={{ ...line(940 + i * 190, 52, rise(12 + i * 5)), fontWeight: 600, lineHeight: 1.3, opacity: 0.92 * (rise(12 + i * 5).opacity as number) }}>
          {q.map((l, j) => <div key={j}>{l}</div>)}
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

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
const Tag: React.FC = () => {
  const f = useCurrentFrame();
  const g = TAGS.find((x) => f >= sec(x.from) && f < sec(x.to));
  if (!g) return null;
  return (
    <div style={{ position: 'absolute', left: X, top: TAG_TOP, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap' }}>
      {g.b}
      <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
      <span style={{ fontWeight: 500, opacity: 0.74 }}>{g.i}</span>
    </div>
  );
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
    {/* 첫 칸 — 보내기 위에서 머뭇거리는 엄지(Omni, 장면 심사 v9 답 4) → 휴대폰으로 다가가 실제 입력 칸(첫 줄 「팀장님, 늦은 시간에 죄송합니다.」 · 보내기 직전, v5 답 4) */}
    {/* 이해 시험 r4 s · h 「0~1.5초 손 장면이 글과 무슨 상관인지 약함」 — 장면 심사 v9 답 4대로 보내려던 그 문장을 엄지 위에 먼저 */}
    <Seq a={S.a} b={S.b}><Table start={0.6} shade dur={S.b - S.a} /><OpenLine /></Seq>
    <Seq a={S.b} b={S.c}><Board drift={0.012} rise={8}><ComposePanel from={S.b} tap={S.bTap} /></Board></Seq>
    {/* 보낸 말풍선은 오른쪽 끝(902)에 붙어 있어 오른쪽 끝을 중심으로 다가간다(5.5초에 1.11배 — 왼쪽 끝 170px) */}
    <Seq a={S.c} b={S.d}><Board drift={0.02} origin={`${BOX.x1}px 0px`}><SentPanel from={S.c} /></Board></Seq>
    <Seq a={S.d} b={S.dAns}><Board drift={0.03}><PolitePanel from={S.d} /></Board></Seq>
    <Seq a={S.dAns} b={S.e}><Slow drift={0.03} y={680}><AnswerBig from={S.dAns} /></Slow></Seq>
    {/* 한 장면(장면 심사 v10 멈춤) — 받은 답(그 줄만 밝게) 한 컷 그대로 → 그 줄을 글 그대로 크게 */}
    <Seq a={S.e} b={S.eBig}><Board drift={0.01}><WarnPanel from={S.e} warn={99} pressAt={-0.4} /></Board></Seq>
    <Seq a={S.eBig} b={S.f}><Slow drift={0.03} y={700}><WarnBig from={S.eBig} at={S.eWarn} /></Slow></Seq>
    {/* 이어 보낸 말풍선(오른쪽 끝 902)과 받은 한 문장(가로 82~890)은 다가가면 오른쪽 안전선을 넘어 천천히 올라가게만 한다 */}
    <Seq a={S.f} b={S.g}><Board drift={0} rise={18}><RePanel from={S.f} /></Board></Seq>
    <Seq a={S.g} b={CTA_FROM}><Board drift={0.016} rise={6}><AfterPanel from={S.g} at={S.gWipe} /></Board></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 보내려던 문장 — 머뭇거리는 엄지 위에 크게(장면 심사 v9 답 4 「첫 칸에 문제의 그 문장을 큰 글씨로 먼저, 엄지가 보내기 위에서 머뭇거리는 긴장을 0초부터」)
const DraftLine: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, 6], [0.6, 1], clamp);
  return (
    <div style={{ position: 'absolute', left: 84, top: 300, fontFamily: KO, fontWeight: 800, fontSize: 84, letterSpacing: '-0.04em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', opacity: p, textShadow: '0 2px 18px rgba(0,0,0,0.5)' }}>
      <div>“이런 일이 또 생기면</div>
      <div>일할 맛이 안 날 것</div>
      <div>같습니다.”</div>
    </div>
  );
};
// 본편 첫 칸 — 큰 글 「팀장님께 보낼 / 긴 문자」 밑에 그 문자의 문제 문장 끝부분(읽을 시간 1.6초에 맞춰 열여섯 자)
const OpenLine: React.FC = () => (
  <div style={{ position: 'absolute', left: 84, top: 622, fontFamily: KO, fontWeight: 700, fontSize: 64, letterSpacing: '-0.04em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', opacity: 0.92, textShadow: '0 2px 18px rgba(0,0,0,0.55)' }}>
    <div>“…일할 맛이</div>
    <div>안 날 것 같습니다”</div>
  </div>
);
// 작은 출처 줄(장면 심사 v9 「짚음을 누가 했는지 화면에 안 나온다」)
const SrcTag: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap' }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);

// 한 장면 심사용 v10 — 보내기 위에서 머뭇거리는 엄지(Omni)와 그 위에 보내려던 문장 → 받은 답(ChatGPT가 받는 사람이 되어 읽음, 그 줄만 밝게) →
// 그 줄을 글 그대로 크게 「“이런 일이 또 생기면 일할 맛이 안 날 것 같습니다.” → 경고하거나 압박하는 느낌.」. 말 없이 그 장면의 화면과 소리만
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Seq a={0} b={SCENE.warn}><Table start={0.6} shade dur={SCENE.warn} /><DraftLine /></Seq>
    <Seq a={SCENE.warn} b={SCENE.big}><Board pt={0} drift={0.01} origin="50% 50%"><WarnPanel from={SCENE.warn} warn={99} big pressAt={-0.4} /></Board><SrcTag b="ChatGPT" i="받는 사람이 되어 읽은 답" top={420} /></Seq>
    <Seq a={SCENE.big} b={SCENE_DUR}><WarnBig from={SCENE.big} at={SCENE.thud} /><SrcTag b="ChatGPT" i="받는 사람이 되어 읽은 답" top={560} /></Seq>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
    <Sequence from={sec(SCENE.warn - 0.05)} durationInFrames={45}><Audio src={staticFile('sfx/pop.wav')} volume={0.2 * MASTER} /></Sequence>
    <Sequence from={sec(SCENE.big - 0.04)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
    <Sequence from={sec(SCENE.thud)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 답의 그 줄(글 그대로 크게)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <SrcTag b="ChatGPT" i="받는 사람이 되어 읽은 답" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap' }}>
      <div>보내기 전에</div>
      <div><span style={{ color: BUTTER }}>먼저 읽혀</span> 보세요</div>
    </div>
    <div style={{ position: 'absolute', left: 84, top: 720, fontFamily: KO, fontWeight: 800, fontSize: 70, letterSpacing: '-0.04em', lineHeight: 1.24, color: '#fff', whiteSpace: 'nowrap', opacity: 0.92 }}>
      <div>“이런 일이 또 생기면</div>
      <div>일할 맛이 안 날 것 같습니다”</div>
    </div>
    <div style={{ position: 'absolute', left: 84, top: 920, fontFamily: KO, fontWeight: 600, fontSize: 62, letterSpacing: '-0.04em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap' }}>
      <Arrow size={62} dir="right" style={{ marginRight: 16 }} />경고하거나 압박하는 느낌
    </div>
  </AbsoluteFill>
);
