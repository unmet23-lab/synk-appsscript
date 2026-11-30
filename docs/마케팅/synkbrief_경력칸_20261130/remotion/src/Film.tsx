// synkbrief B79 「이력서 경력 칸이 비었다면 — ChatGPT가 다섯 번 묻고 세 줄로」 본편 — 수요 장부 synkbrief 9번(이력서 경력 칸, 한 사람의 한 가지 일).
// 결(장부 머리말 「화면 결」): 실제 화면(판)을 아래에 두고 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 우리가 더하지 않는다(말풍선 · 글쓰기 칸은 ChatGPT 화면의 것). 짚는 줄은 그 줄 밖을 어둡게 누른다.
// 화면은 모두 2026-11-30 ChatGPT 임시 채팅에 실제로 보내고 받은 두 대화(A1 · B1)다(scripts/재료.py). 경력은 우리가 정한 가상 경력이다.
// 본보기: synkbrief_보내기전_20261129(B78)의 판 · 큰 글 · 누름 · 쓸림 부품. 글이 든 조각은 처음부터 안전선(가로 82~902 · 아래 1408) 안에 둔다.
// 첫 칸은 Omni 1.2 Flash로 구운 책상 영상(빈 경력 칸 위에서 멈춘 펜, 영상칸/)이고 2.0초에 실제 입력 칸으로 넘어간다. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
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
const BG = `rgb(${(SZ._bg ?? [13, 13, 13]).join(',')})`; // ChatGPT 어두운 화면 바탕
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
const DIM = 'rgba(13,13,13,0.66)'; // 짚는 줄 밖을 누르는 어둠(ChatGPT 바탕색)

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

// 위에서부터 써지는 것처럼 드러낸다(실제 답이 위 줄부터 나오는 순서) — p = 0~1
const RevealPic: React.FC<{ n: string; k: number; x?: number; y: number; p: number; children?: React.ReactNode }> = ({ n, k, x, y, p, children }) => {
  const [w, h] = SZ[n];
  return (
    <div style={{ position: 'absolute', left: x ?? BOX.x0, top: y, width: w * k, height: h * k }}>
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 0 ${Math.max(0, (1 - p) * 100)}% 0)` }}>
        <Img src={img(n)} style={{ position: 'absolute', left: 0, top: 0, width: w * k, height: h * k, display: 'block' }} />
      </div>
      {children}
    </div>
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
// 누르기 직전 — 보내기 단추 둘레에 옅은 둥근 빛이 숨 쉬듯 머문다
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

// ── 판의 내용(판 좌표: 0 = 판 윗변) ──
const K_FULL = (BOX.x1 - BOX.x0) / 1075; // 화면 폭 조각(1075px)을 상자 폭에
const K_ANS = (BOX.x1 - BOX.x0) / 1015; // 좌우 여백을 조금 덜어 낸 답 조각(1015px)을 상자 폭에
const K_BLOCK = (BOX.x1 - BOX.x0) / 1000; // 글쓰기 칸(1000px) — 전후는 같은 배율, 같은 자리

// 보내기 전 — 입력 칸의 글과 보내기 단추. tap에 단추 자리에 누른 빛
const ComposePanel: React.FC<{ n: 'a_compose' | 'b_compose'; send: string; from: number; tap: number }> = ({ n, send, from, tap }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const k = K_FULL;
  const [, h] = SZ[n];
  const y = (BOX.h - h * k) / 2 - 60;
  const [sx, sy] = SZ[send];
  return (
    <Pic n={n} k={k} y={y}>
      <Hover t={t} from={from} tap={tap} x={sx * k} y={sy * k} />
      <Tap t={t} at={tap + 0.12} x={sx * k} y={sy * k} />
    </Pic>
  );
};

// 전(A1) — 보낸 말풍선(오른쪽)과 받은 세 줄(글쓰기 칸)이 위에서부터 써진다
const AArrive: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const pb = inAt(t, from, 0.25);
  const kb = 1.0;
  const bw = SZ.a_bub[0] * kb;
  const yb = 30;
  const ya = yb + SZ.a_bub[1] * kb + 50;
  const reveal = interpolate(t, [from + 0.25, from + 0.8], [0, 1], { ...clamp, easing: EASE_IO });
  return (
    <>
      <Pic n="a_bub" k={kb} x={BOX.x1 - bw} y={yb + (1 - pb) * 30} style={{ opacity: pb }} />
      <RevealPic n="a_block" k={K_BLOCK} y={ya} p={reveal} />
    </>
  );
};

// 전(A1) — 받은 세 줄과 그 밑 한 줄. 밑 한 줄(「일반적인 카페 업무를 기준으로 …」)만 밝게
const ANote: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const [, h] = SZ.a_ans;
  const press = interpolate(t, [from + 0.35, from + 0.7], [0, 1], clamp);
  const noteTop = 1088 - 527; // a_ans 안 밑 한 줄의 윗변(재료.py)
  return (
    <Pic n="a_ans" k={K_ANS} y={(BOX.h - h * K_ANS) / 2 - 80}>
      <Press n="a_ans" k={K_ANS} bands={[[noteTop - 6, h]]} p={press} />
    </Pic>
  );
};

// 화면 글을 글 그대로 크게(따옴표) — 줄마다 뜨는 초. 한 줄 안의 { } 는 밝기를 따로 다루는 토막
type Seg = { s: string; key?: string };
const QuoteBig: React.FC<{ from: number; top: number; size: number; lines: { segs: Seg[]; at: number }[]; lit?: (key: string, t: number) => number; drop?: (key: string, t: number) => number; weight?: number; lh?: number }> = ({ from, top, size, lines, lit, drop, weight = 800, lh = 1.22 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  return (
    <div style={{ position: 'absolute', left: 84, top, fontFamily: KO, fontSize: size, fontWeight: weight, letterSpacing: '-0.04em', lineHeight: lh, color: '#fff', whiteSpace: 'nowrap' }}>
      {lines.map((l, i) => {
        const p = inAt(t, l.at, 0.3);
        const hang = l.segs[0]?.s.startsWith('“') ? '-0.2em' : undefined; // 여는 따옴표는 내어 쓴다(미학 맹검 05) — 안전선 65px 안으로 0.2em만(올리기 전 검사 「왼쪽 끝 53px」)
        return (
          <div key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 24}px)`, marginLeft: hang }}>
            {l.segs.map((g, j) => (
              <span key={j} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: g.key && lit ? lit(g.key, t) : 1, transform: g.key && drop ? `translateY(${drop(g.key, t)}px)` : undefined }}>{g.s}</span>
            ))}
          </div>
        );
      })}
    </div>
  );
};

// 전(A1) 밑 한 줄을 글 그대로 크게 — 웃음 칸(「제 얘기가 아니라, 그냥 카페 얘기」)
const NoteBig: React.FC<{ from: number }> = ({ from }) => (
  <AbsoluteFill style={{ background: BG }}>
    {/* 이해 시험 r1 G 「6초 검은 화면에 긴 설명」 — 네 줄 인용을 앞 두 줄로 줄였다 */}
    <QuoteBig from={from} top={720} size={88} lines={[
      { segs: [{ s: '“일반적인 카페 업무를' }], at: from },
      { segs: [{ s: '기준으로 작성했으니…”' }], at: from },
    ]} />
  </AbsoluteFill>
);

// 후(B1) — 같은 첫 문장 뒤에 붙인 한 줄을 글 그대로 크게
const AskBig: React.FC<{ from: number; at2: number }> = ({ from, at2 }) => (
  <AbsoluteFill style={{ background: BG }}>
    <QuoteBig from={from} top={560} size={88} lines={[
      { segs: [{ s: '“한 번에 하나씩' }], at: from },
      { segs: [{ s: '다섯 번만 물어봐.' }], at: from },
      { segs: [{ s: '내가 말하지 않은 건' }], at: at2 },
      { segs: [{ s: '쓰지 마.”' }], at: at2 },
    ]} />
  </AbsoluteFill>
);

// 질문 1/5와 내 첫째 답(실제 화면). r1까지는 「만들었다고」에 대화 한 장을 질문 5/5까지 훑어 내렸다(이해 시험 r1 셋 다 「글씨가 작아 못 읽음」으로 뺐다)
const RestStack: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  // 최종 확인 미흡(11-30 19:03) 작은 흠 「넷이 한꺼번에 떠 하나 남짓만 읽힌다 · 넷째 아랫변이 아래 캡션 띠에 닿는다」 —
  // 조금 줄여 위로 올리고(0.86 → 0.8, 위 여백 20 → 0), 다섯째(「지각」) 답이 뜬 뒤에는 앞 셋을 눌러 그 답만 밝게 둔다
  const k = 0.8;
  const ns = ['b_bub2', 'b_bub3', 'b_bub4', 'b_bub5'];
  // 12-01: r7까지는 이 칸이 QAPanel 안에서 앞 칸의 시계(S.e부터)를 받아 2.1초 앞서 가 넷이 첫 프레임부터 다 떠 있었다 — 제 Sequence(S.eRest부터)로 뺐다.
  // 판 위 그늘(40px) 아래에서 시작한다(r8 첫 판은 첫 말풍선 윗줄이 그늘에 걸렸다)
  const lastAt = from + (ns.length - 1) * 0.2;
  const dim = interpolate(t, [lastAt + 0.45, lastAt + 0.7], [1, 0.38], clamp);
  let y = 40;
  return (
    <>
      {ns.map((n, i) => {
        const p = inAt(t, from + i * 0.2, 0.22);
        const top = y;
        y += SZ[n][1] * k + 12;
        return <Pic key={n} n={n} k={k} x={BOX.x1 - SZ[n][0] * k} y={top + (1 - p) * 24} style={{ opacity: p * (i < ns.length - 1 ? dim : 1) }} />;
      })}
    </>
  );
};
const QAPanel: React.FC<{ from: number; bub: number }> = ({ from, bub }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const pq = inAt(t, from, 0.25);
  const pb = inAt(t, bub, 0.3);
  const kq = K_ANS;
  const kb = 1.1;
  const yq = 40;
  const yb = yq + SZ.b_q1[1] * kq + 40;
  return (
    <>
      <Pic n="b_q1" k={kq} y={yq + (1 - pq) * 30} style={{ opacity: pq }} />
      <Pic n="b_bub1" k={kb} x={BOX.x1 - SZ.b_bub1[0] * kb} y={yb + (1 - pb) * 30} style={{ opacity: pb }} />
    </>
  );
};

// 후(B1) — 받은 세 줄(실제 화면)이 위에서부터 써진다
const BArrive: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const pl = inAt(t, from, 0.25);
  const yl = 40;
  const yb = yl + SZ.b_lead[1] * K_ANS + 30;
  const reveal = interpolate(t, [from + 0.1, from + 0.6], [0, 1], { ...clamp, easing: EASE_IO });
  return (
    <>
      <Pic n="b_lead" k={K_ANS} y={yl} style={{ opacity: pl }} />
      {/* 첫 컷 검사 v1~v3 #66 「뒤 두 항목을 읽을 틈이 없다」 — 써지는 칸에는 글쓰기 칸의 머리와 첫 항목만 둔다(그 첫 항목이 다음 칸에 크게 선다). 세 항목 전부는 전후 칸에서 본다 */}
      <RevealPic n="b_block1" k={K_BLOCK} y={yb} p={reveal} />
    </>
  );
};

// 받은 첫 줄을 글 그대로 크게 — 위에 내 답(실제 말풍선). 내 말이 옮겨진 토막만 밝고 나머지는 옅게.
// 「지각」에 위 말풍선이 다섯째 답으로 바뀌고 「지각 없이」가 밝아진다
const LINE1: { segs: Seg[] }[] = [
  { segs: [{ s: '“카페 1년 근무, ', key: 'rest' }, { s: '지각 없이', key: 'jigak' }] },
  { segs: [{ s: '오전 단독 오픈', key: 'open' }, { s: ' 및', key: 'rest' }] },
  { segs: [{ s: '일평균 약 80잔', key: 'cups' }, { s: ' 음료 제조”', key: 'rest' }] },
];
const LinePanel: React.FC<{ from: number; jigak: number; bright?: number; top?: number }> = ({ from, jigak, bright, top = PT + 40 }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const b0 = bright ?? from - 0.3; // 첫 컷 검사 v3 「처음에 문장 전체가 밝아 구절 강조가 늦다」 — 뜰 때부터 옮겨진 토막만 밝게
  const kb = 1.0;
  const bw = SZ.b_bub1[0] * kb;
  const p1 = inAt(t, from, 0.25);
  const swapOut = interpolate(t, [jigak - 0.16, jigak - 0.02], [1, 0], clamp); // 미학 맹검 03 「바뀌는 순간 두 말풍선 글자가 겹쳐 깨져 보임」 — 앞 것이 다 사라진 뒤 다음 것이 뜬다
  const swapIn = interpolate(t, [jigak, jigak + 0.14], [0, 1], clamp);
  // 장면 심사 v5 답 4 「문장이 대답보다 먼저 완성돼 지어낸 숫자처럼 보인다 — 대답이 나올 때마다 그 조각만 문장에 붙게」:
  // 옮겨진 토막(「오전 단독 오픈」 · 「일평균 약 80잔」 · 「지각 없이」)은 비어 있다가, 위 말풍선의 그 대답이 보인 뒤 위에서 내려와 붙는다
  const dimRest = interpolate(t, [b0, b0 + 0.3], [1, 0.4], clamp);
  const at = (key: string) => (key === 'jigak' ? jigak + 0.15 : from + 0.5);
  const lit = (key: string, tt: number) => {
    if (key === 'rest') return dimRest;
    return interpolate(tt, [at(key), at(key) + 0.25], [0, 1], clamp);
  };
  const drop = (key: string, tt: number) => (key === 'rest' ? 0 : interpolate(tt, [at(key), at(key) + 0.3], [-36, 0], { ...clamp, easing: EASE_OUT }));
  const jolt = interpolate(t, [jigak - 0.02, jigak + 0.06, jigak + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: BOX.x1 - bw, top: top + (1 - p1) * 30, width: bw, height: SZ.b_bub1[1] * kb, opacity: p1 }}>
        <Img src={img('b_bub1')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: swapOut }} />
        <Img src={img('b_bub5')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: swapIn }} />
      </div>
      <div style={{ position: 'absolute', inset: 0, transform: `translateX(${jolt * 6}px)` }}>
        <QuoteBig from={from} top={top + SZ.b_bub1[1] * kb + 100} size={72} weight={800} lh={1.36} lines={LINE1.map((l) => ({ segs: l.segs, at: from }))} lit={lit} drop={drop} />
      </div>
    </AbsoluteFill>
  );
};

// 전후 — 같은 크기, 같은 자리. 받은 세 줄을 글 그대로 다시 짜서 둔다(전 A1 → 「이번엔」에 후 B1).
// 이해 시험 r2 s · h · G 「20초 비교 글씨가 작아 못 읽음 · 흰 세로 줄이 글을 가림 · 그 줄의 뜻을 모름」 — 화면 조각 쓸림 대신 큰 글, 바뀜은 살짝 올라오며 바뀐다
// 줄은 손으로 나눴다(미학 맹검 04 「둘째 항목의 『관리』 두 글자만 다음 줄로 떨어짐」). 글은 받은 답 그대로다
const A3 = ['카페에서 1년간 근무하며|커피 및 음료 제조, 고객 응대 담당', '주문 접수, POS 결제 및|매장 위생·재고 관리', '동료 직원과의 원활한 협업을|통한 효율적인 매장 운영 지원'].map((x) => x.replace(/\|/g, '\n'));
const B3 = ['카페 1년 근무, 지각 없이|오전 단독 오픈 및 일평균|약 80잔 음료 제조', '고객 주문·결제 및 단골 고객|맞춤 응대, 신규 아르바이트|직원 2명 음료 제조 교육', '매주 우유 및 컵 재고 확인,|필요 발주 수량 파악 및|점주 전달'].map((x) => x.replace(/\|/g, '\n'));
// said = 첫 항목 첫 줄(내가 말한 토막 「카페에서 1년간 근무하며」)의 밝기 — 전 세 줄에서 말하지 않은 나머지만 밝게 남긴다(최종 확인 미흡 11-30 19:03)
const Items: React.FC<{ items: string[]; said?: number; style?: React.CSSProperties }> = ({ items, said = 1, style }) => (
  <div style={{ position: 'absolute', left: BOX.x0 + 4, top: 50, width: BOX.x1 - BOX.x0 - 30, fontFamily: KO, fontSize: 46, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1.32, color: '#fff', ...style }}>
    {items.map((it, i) => {
      const [head, ...tail] = it.split('\n');
      return (
        <div key={i} style={{ position: 'relative', paddingLeft: 38, marginBottom: 22, wordBreak: 'keep-all', whiteSpace: 'pre-line' }}>
          <span style={{ position: 'absolute', left: 0, top: 0 }}>•</span>
          {i === 0 && said < 1 ? <><span style={{ opacity: said }}>{head}</span>{'\n' + tail.join('\n')}</> : it}
        </div>
      );
    })}
  </div>
);
// 최종 확인 미흡(11-30 19:03) 작은 흠 「앞뒤 세 줄이 같은 자리에서 겹쳐 녹으며 글자가 포개진다」 — 앞 세 줄을 다 지운 뒤 뒤 세 줄을 올린다
const SwapPanel: React.FC<{ from: number; at: number; said: number }> = ({ from, at, said }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = inAt(t, from, 0.25);
  const out = interpolate(t, [at - 0.24, at - 0.04], [1, 0], clamp);
  const q = inAt(t, at, 0.3);
  // 화면 글 검사(12-01): 보이는 동안 누르면 「새 글」로 잡혀 첫 항목을 읽을 틈이 모자란다 — 뜰 때부터 말한 토막만 눌러 둔다(said는 기록용)
  const sd = said > 0 ? 0.4 : 1;
  return (
    <>
      {out > 0 ? <Items items={A3} said={sd} style={{ opacity: p * out * 0.92, transform: `translateY(${(1 - p) * 24}px)` }} /> : null}
      {q > 0 ? <Items items={B3} style={{ opacity: q, transform: `translateY(${(1 - q) * 24}px)` }} /> : null}
    </>
  );
};

// 끝 — 받은 첫 줄의 세 토막을 글 그대로 크게(이 편에서 가장 센 장면을 다시)
const EndBig: React.FC<{ from: number }> = ({ from }) => (
  <AbsoluteFill style={{ background: BG }}>
    <QuoteBig from={from} top={700} size={84} lines={[
      { segs: [{ s: '“지각 없이' }], at: from },
      { segs: [{ s: '오전 단독 오픈' }], at: from },
      { segs: [{ s: '일평균 약 80잔”' }], at: from },
    ]} />
  </AbsoluteFill>
);

// 판 한 장 — 들어올 때 1.015배에서 내려앉고 천천히 다가간다(다가감의 중심은 상자 왼쪽 위)
// 판 아래 1428px부터는 바탕색으로 덮는다(안전선)
const SAFE_BOTTOM = 1428;
const Board: React.FC<{ pt?: number; drift?: number; rise?: number; origin?: string; pop?: boolean; children: React.ReactNode }> = ({ pt = PT, drift = 0.012, rise = 0, origin = `${BOX.x0}px 0px`, pop = true, children }) => {
  const f = useCurrentFrame();
  const z = (pop ? interpolate(f, [0, 8], [1.015, 1], { ...clamp, easing: EASE_OUT }) : 1) * (1 + (f / FPS) * drift);
  const cut = SAFE_BOTTOM - pt;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: 0, top: pt, width: 1080, height: 1920 - pt, overflow: 'hidden', background: BG }}>
        <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-(f / FPS) * rise}px) scale(${z})`, transformOrigin: origin }}>{children}</div>
        {pt > 0 ? <div style={{ position: 'absolute', left: 0, top: cut - 56, width: 1080, height: 1920, background: `linear-gradient(to bottom, rgba(13,13,13,0) 0px, ${BG} 56px, ${BG} 100%)` }} /> : null}
        {pt > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 40, background: `linear-gradient(to bottom, ${BG} 0px, rgba(13,13,13,0) 40px)` }} /> : null}
      </div>
    </AbsoluteFill>
  );
};
// 다시 짠 큰 글 판(AbsoluteFill)도 같은 셈으로 천천히 다가간다 — 왼쪽 위(x, y)가 중심
const Slow: React.FC<{ drift: number; x?: number; y: number; children: React.ReactNode }> = ({ drift, x = 84, y, children }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ transform: `scale(${1 + (f / FPS) * drift})`, transformOrigin: `${x}px ${y}px` }}>{children}</AbsoluteFill>;
};

// 빈 경력 칸 위에서 멈춘 펜(Omni 영상) — 끝에 휴대폰 쪽으로 다가가며 어두워진다. shade면 위에 그늘을 얹어 큰 글을 둔다
const Desk: React.FC<{ start: number; shade?: boolean; dur: number; push?: boolean }> = ({ start, shade, dur, push = true }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const pp = push ? interpolate(t, [dur - 0.45, dur], [0, 1], { ...clamp, easing: Easing.bezier(0.5, 0, 0.75, 0) }) : 0;
  const z = (1.04 + t * 0.02) * (1 + 0.9 * pp);
  const fade = push ? interpolate(t, [dur - 0.3, dur], [0, 1], clamp) : 0;
  return (
    <AbsoluteFill style={{ background: `rgb(${SHADE})`, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile('vid/o1.mp4')} muted startFrom={sec(start)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${z})`, transformOrigin: '84% 58%' }} />
      {shade ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 820, background: `linear-gradient(to bottom, rgba(${SHADE},0.86) 0%, rgba(${SHADE},0.72) 55%, rgba(${SHADE},0) 100%)` }} /> : null}
      {fade > 0 ? <div style={{ position: 'absolute', inset: 0, background: BG, opacity: fade }} /> : null}
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리(lib/Ending.tsx의 표지 A 틀). @synkbrief는 키워드 DM이 없어 「아래 글」로 안내한다
// 이해 시험 r1 h 「『아래 글』이 가리키는 글이 영상에 없다」 — 그 한 줄을 더 크게 세 줄로(끝 말은 「복사할 한 줄은 영상 아래에 그대로 있어요」)
const CTA_PROMPT = ['“한 번에 하나씩', '다섯 번만 물어봐.', '내가 말하지 않은 건 쓰지 마.”'];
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
        {/* 올리기 전 검사 「끝 줄이 지난 편 B78 『보낸 두 줄은 아래 글에 적어 뒀어요』와 같다」 — 끝 말을 바꿨다 */}
        <div style={line(600, 88, rise(2))}>복사할 한 줄은</div>
        <div style={line(600 + 97 + 28, 88, rise(8))}>
          <span style={{ color: BUTTER }}>영상 아래에</span> 있어요
        </div>
        <div style={{ ...line(930, 60, rise(12)), fontWeight: 700, lineHeight: 1.28, opacity: 0.95 * (rise(12).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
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

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
const TagLine: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap' }}>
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
    {/* 첫 칸 — 빈 경력 칸 위에서 멈춘 펜과 켜진 휴대폰(Omni) → 휴대폰으로 다가가 실제 입력 칸 */}
    <Seq a={S.a} b={S.b}><Desk start={0.3} shade dur={S.b - S.a} /></Seq>
    <Seq a={S.b} b={S.bAns}><Board drift={0.012} rise={6}><ComposePanel n="a_compose" send="_send_a" from={S.b} tap={S.bTap} /></Board></Seq>
    <Seq a={S.bAns} b={S.c}><Board drift={0.01}><AArrive from={S.bAns} /></Board></Seq>
    <Seq a={S.c} b={S.cQuote}><Board drift={0.015}><ANote from={S.c} /></Board></Seq>
    {/* 웃음 칸 — 받은 세 줄 밑에 붙은 말을 글 그대로 크게 */}
    <Seq a={S.cQuote} b={S.d}><Slow drift={0.045} y={720}><NoteBig from={S.cQuote} /></Slow></Seq>
    <Seq a={S.d} b={S.dBig}><Board drift={0.012} rise={6}><ComposePanel n="b_compose" send="_send_b" from={S.d} tap={S.dTap} /></Board></Seq>
    <Seq a={S.dBig} b={S.e}><Slow drift={0.035} y={560}><AskBig from={S.dBig} at2={S.dBig2} /></Slow></Seq>
    <Seq a={S.e} b={S.eRest}><Board drift={0.02} rise={12}><QAPanel from={S.e} bub={S.eBub} /></Board></Seq>
    <Seq a={S.eRest} b={S.f}><Board drift={0.01} rise={0} pop={false}><RestStack from={S.eRest} /></Board></Seq>
    <Seq a={S.f} b={S.fLine}><Board drift={0.01}><BArrive from={S.f} /></Board></Seq>
    {/* 한 장면(반전) — 받은 첫 줄을 글 그대로 크게, 위에 내 답. 「지각」에 다섯째 답과 「지각 없이」 */}
    <Seq a={S.fLine} b={S.g}><Slow drift={0.03} y={PT}><LinePanel from={S.fLine} jigak={S.fJigak} /></Slow></Seq>
    {/* 최종 확인 미흡(11-30 19:03) 큰 흠 「22.65~23.95초 받은 세 줄이 위로 밀리며 첫 줄이 위 가림에 잘린다」 — 올라감을 빼고 제자리에서 천천히 다가가기만 */}
    <Seq a={S.g} b={S.hBig}><Board drift={0.01} rise={0}><SwapPanel from={S.g} at={S.gAfter} said={S.gSaid} /></Board></Seq>
    <Seq a={S.hBig} b={CTA_FROM}><Slow drift={0.04} y={700}><EndBig from={S.hBig} /></Slow></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용 — v4까지는 빈 경력 칸 위 멈춘 펜(Omni) → 내 첫째 답 → 받은 첫 항목이 써짐 → 첫 항목을 크게 → 다섯째 답과 「지각 없이」(장면 심사 v4 넘김 · 2)
// v5(장면 심사 v4 답 4 「가장 센 대목 — 『딱히 없는데… 지각은 한 번도 안 했어』가 『지각 없이』로 바뀌는 장면을 첫 1초로, 위에 『경력 칸에 쓸 게 없다면?』」):
// 0초부터 큰 물음 글과 다섯째 답 말풍선 → 1.4초 받은 첫 항목을 큰 글로(「지각 없이」만 밝게) → 3.4초 위 말풍선이 첫째 답으로 바뀌고 「오전 단독 오픈」 · 「일평균 약 80잔」도 밝아짐
const SceneLine: React.FC<{ from: number; line: number; swap: number }> = ({ from, line, swap }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const kb = 1.15;
  const bw = SZ.b_bub5[0] * kb;
  const bh = SZ.b_bub5[1] * kb;
  const top = 640;
  const p1 = inAt(t, from, 0.2);
  const sw = interpolate(t, [swap - 0.12, swap + 0.12], [0, 1], clamp);
  const lit = (key: string, tt: number) => {
    if (key === 'jigak') return 1;
    if (key === 'rest') return 0.4;
    return tt >= swap ? interpolate(tt, [swap, swap + 0.2], [0.4, 1], clamp) : 0.4;
  };
  const jolt = interpolate(t, [line - 0.02, line + 0.06, line + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap' }}>
        <div>경력 칸에 쓸 게</div>
        <div><span style={{ color: BUTTER }}>없다면</span>?</div>
      </div>
      <TagLine b="ChatGPT" i={t >= swap ? '주로 한 일을 묻는 질문에 한 답' : '칭찬받은 일 있냐는 질문에 한 답'} top={TAG_TOP} />
      <div style={{ position: 'absolute', left: BOX.x1 - bw, top: top + (1 - p1) * 20, width: bw, height: bh, opacity: p1 }}>
        <Img src={img('b_bub5')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 1 - sw }} />
        <Img src={img('b_bub1')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: sw }} />
      </div>
      {t >= line ? (
        <div style={{ position: 'absolute', inset: 0, transform: `translateX(${jolt * 6}px)` }}>
          <QuoteBig from={from} top={top + bh + 90} size={72} weight={800} lh={1.36} lines={LINE1.map((l) => ({ segs: l.segs, at: line }))} lit={lit} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Seq a={0} b={SCENE_DUR}><SceneLine from={0} line={SCENE.line} swap={SCENE.swap} /></Seq>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.14, 0.22, 0.22, 0], clamp) * MASTER} />
    <Sequence from={sec(SCENE.line - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    <Sequence from={sec(SCENE.swap - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/tok.wav')} volume={0.2 * MASTER} /></Sequence>
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 첫 줄(글 그대로 크게)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <TagLine b="ChatGPT" i="다섯 번 답하고 받은 첫 줄" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 112, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap' }}>
      <div>경력 칸이 비면</div>
      <div><span style={{ color: BUTTER }}>먼저 묻게</span> 하세요</div>
    </div>
    <div style={{ position: 'absolute', left: 84, top: 720, fontFamily: KO, fontWeight: 800, fontSize: 78, letterSpacing: '-0.04em', lineHeight: 1.22, color: '#fff', whiteSpace: 'nowrap', opacity: 0.94 }}>
      <div>“지각 없이</div>
      <div>오전 단독 오픈</div>
      <div>일평균 약 80잔”</div>
    </div>
  </AbsoluteFill>
);
