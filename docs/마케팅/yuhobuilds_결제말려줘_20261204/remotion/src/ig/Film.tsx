// 「147만 원 노트북 결제 직전 — 클로드에게 '사지 말아야 할 이유 세 개만'」 본편(장부 Y88, 12-04 07시 회차).
// 몽글이는 Omni 1.2 Flash 샷(영상칸/), 나머지는 범수 보이스오버와 클로드 웹 시크릿 대화 · 다나와 상품 화면의 실제 캡처다(public/img, 시안/재료모으기.py).
// 화면 결: 위 큰 글자가 곧 말(GPT 이미지 손글씨 · public/hand) · 검정 · 흰 + 버터 한 색. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
// 칸 바탕은 클로드 화면과 같은 먹색 칸과 종이색 칸을 번갈아 둔다(같은 구도 잇달아 붙이지 않기).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { HAND } from './hand';
import { BGM, IMG, LEN, LEN_POST, SFX, SFX_END, T, TG, VO } from './timeline';

export type Ending_ = 'dm' | 'post';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const PAPER = '#F2ECE1';
const LEFT = 79;
const MASTER = 0.8;

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
/** 시퀀스 안에서 지금 시각(초, 편 전체 기준). */
const useT = (start: number) => useCurrentFrame() / FPS + start;

type R = { x: number; y: number; w: number; h: number };

// ───────────────────────── 부품 ─────────────────────────

/** 손글씨(public/hand) — h는 글자 높이, 폭이 maxW를 넘으면 줄인다. 들어올 때 한 번 튀어 오른다. */
const Hand: React.FC<{ t: number; at: number; n: string; top: number; left?: number; h?: number; color?: 'ink' | 'white' | 'butter'; out?: number; center?: boolean; maxW?: number }> = ({ t, at, n, top, left = LEFT - 6, h = 104, color = 'ink', out, center = false, maxW = 846 }) => {
  const [w0, h0] = HAND[n];
  const k = Math.min(h / h0, maxW / w0);
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.86, 1.05, 1], clamp);
  const w = w0 * k;
  return (
    <Img
      src={staticFile(`hand/${n}_${color}.png`)}
      style={{ position: 'absolute', left: center ? 492 - w / 2 : left, top: top + (h - h0 * k) / 2, width: w, height: h0 * k, opacity: a, transform: `scale(${pop})`, transformOrigin: center ? '50% 60%' : '0% 60%', filter: color === 'ink' ? undefined : 'drop-shadow(0 4px 14px rgba(10,10,10,0.6))' }}
    />
  );
};

const TopShade: React.FC<{ solid: number; fade: number; o?: number }> = ({ solid, fade, o = 1 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.72) 0, rgba(10,10,10,0.55) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 몽글이 Omni 샷(720×1280을 화면 가득) — 소리는 끈다. */
const Shot: React.FC<{ vid: string; from?: number; zoom?: number; ox?: number; oy?: number }> = ({ vid, from = 0, zoom = 1, ox = 540, oy = 1150 }) => (
  <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 실제 화면 한 조각 — 그림(img)의 y0~y1 띠를 폭 w로 보이고, 상자(boxes: [자리, 나타남 0~1])에 버터 테를 두른다. */
const Shot2D: React.FC<{ src: string; iw: number; y0: number; y1: number; w: number; boxes?: [R, number][]; style?: React.CSSProperties; radius?: number; dark?: boolean }> = ({ src, iw, y0, y1, w, boxes = [], style, radius = 26, dark = true }) => {
  const k = w / iw;
  return (
    <div style={{ position: 'absolute', width: w, height: (y1 - y0) * k, overflow: 'hidden', borderRadius: radius, backgroundColor: dark ? '#1f1e1d' : '#fff', boxShadow: dark ? '0 16px 44px rgba(0,0,0,0.5)' : '0 14px 44px rgba(60,40,0,0.32)', ...style }}>
      <Img src={staticFile(`img/${src}`)} style={{ position: 'absolute', left: 0, top: -y0 * k, width: w, display: 'block' }} />
      {boxes.map(([r, p], i) =>
        p <= 0 ? null : (
          <div key={i} style={{ position: 'absolute', left: r.x * k - 8, top: (r.y - y0) * k - 8, width: r.w * k + 16, height: r.h * k + 16, border: `7px solid ${BUTTER}`, borderRadius: 14, opacity: p, transform: `scale(${1.06 - 0.06 * p})` }} />
        ),
      )}
    </div>
  );
};

// ───────────────────────── 장면 ─────────────────────────

/** ① 결과 전후 — 같은 상품 화면에 물은 두 답. 위 「그냥 물으면」(A0c 「무난한 선택」), 아래 「쓰임 붙여 물으면」(B4 「예산을 47만 원 넘깁니다」).
 *  again이면 ⑨ 전후 다시 — 같은 두 칸 위에 「무난한 선택」 ↔ 「47만 원」을 크게. */
export const Hook: React.FC<{ again?: boolean; bare?: boolean }> = ({ again = false, bare = false }) => {
  const start = again ? T.again : 0;
  const t = useT(start);
  // 첫 장(0초)부터 제목 · 상품 띠 · 위 답이 서 있다(빈 검정으로 열지 않는다). 아래 답만 0.55초에 들어온다.
  const aIn = again ? appear(t, start, 0.25) : 1;
  const bIn = appear(t, start + (again ? 0.15 : T.botIn), 0.25);
  const flip = again ? appear(t, start + 0.3, 0.2) : appear(t, T.flip, 0.2);
  const zoom = 1 + 0.035 * interpolate(t, [start, start + (again ? T.cta - T.again : T.open)], [0, 1], clamp);
  const A = IMG.a1, B = IMG.b1;
  return (
    <AbsoluteFill style={{ backgroundColor: INK, transform: `scale(${zoom})`, transformOrigin: '540px 820px' }}>
      {!bare && !again && <Hand t={t} at={-1} n="h1" top={278} h={100} color="white" />}
      {!bare && !again && <Hand t={t} at={T.flip - 0.1} n="h2" top={392} h={118} color="butter" />}
      {!bare && again && <Hand t={t} at={T.again + 0.05} n="b1" top={278} h={104} color="white" />}
      {!bare && again && <Hand t={t} at={T.again + 0.45} n="d1" top={396} h={132} color="butter" />}
      {/* 같은 입력 — 클로드에 올린 상품 화면의 값 · 구매 단추 띠 */}
      <Shot2D src="product.png" iw={IMG.product.w} y0={1575} y1={1895} w={800} dark={false} boxes={[[IMG.product.price, flip * 0.9]]} style={{ left: 140, top: 552 + (1 - aIn) * 24, opacity: aIn }} />
      <div style={{ opacity: aIn, transform: `translateY(${(1 - aIn) * 30}px)` }}>
        <Hand t={t} at={-1} n="lb_a" top={782} left={LEFT - 6} h={50} color="white" />
        <Shot2D src="a1.png" iw={A.w} y0={770} y1={985} w={870} boxes={[[A.concl1, flip], [A.concl2, flip]]} style={{ left: 50, top: 840 }} />
      </div>
      <div style={{ opacity: bIn, transform: `translateY(${(1 - bIn) * 30}px)` }}>
        <Hand t={t} at={-1} n="lb_b" top={1036} left={LEFT - 6} h={50} color="white" />
        <Shot2D src="b1.png" iw={B.w} y0={96} y1={392} w={870} boxes={[[B.h1, flip]]} style={{ left: 50, top: 1094 }} />
      </div>
    </AbsoluteFill>
  );
};

/** ① 결과 전후(첫 칸) — 밤 책상, 몽글이가 파란 단추가 뜬 휴대폰으로 신나 뛰어가는 영상(Omni o_open 0.6초부터) 위에 두 답을 크게 맞붙인다.
 *  「대답이 정반대」 한 줄 · 실제 상품 화면의 값과 구매 단추 · 좌우 두 답(A0c 「무난한 선택」 ↔ B4 「47만 원 넘김」). 장면 심사 v4 「첫 1초가 작은 글씨 캡처뿐 · 몽글이가 3초에야」와
 *  v6 「글이 많다 · 걸린 돈과 결제 순간이 안 보인다」(두 심사관이 함께 짚은 곳)로 바꿨다.
 *  실제 캡처는 ③ · ⑤ 칸과 ⑨ 전후 다시 칸(Hook again)에서 크게 보인다. 0초 첫 장부터 영상 · 제목 · 위 답이 서 있다. */
export const HookOpen: React.FC<{ bare?: boolean }> = ({ bare = false }) => {
  const t = useT(0);
  const bIn = appear(t, T.botIn, 0.2);
  const P = IMG.product;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_open.mp4" from={0.6} zoom={1.04 + 0.04 * interpolate(t, [0, T.open], [0, 1], clamp)} ox={560} oy={1250} />
      <TopShade solid={430} fade={820} o={0.85} />
      {!bare && <Hand t={t} at={-1} n="h2" top={272} h={104} color="white" center maxW={860} />}
      {/* 걸린 돈 — 클로드에 올린 실제 상품 화면의 값 · 구매 단추(장면 심사 v6 「걸린 돈이나 결제 순간이 안 보인다」) */}
      <Shot2D src="product.png" iw={P.w} y0={1575} y1={1895} w={760} dark={false} boxes={[[P.buy, appear(t, T.flip, 0.2)]]} style={{ left: 160, top: 398 }} />
      {/* 두 답을 좌우로 맞붙인다 — 왼쪽 「그냥 물으면 → 무난한 선택」, 오른쪽 「쓰임 붙여 물으면 → 47만 원 넘김」 */}
      {!bare && <Hand t={t} at={-1} n="lb_a" top={604} left={70} h={40} color="white" />}
      {!bare && <Hand t={t} at={-1} n="b1" top={650} left={70} h={70} color="white" maxW={420} />}
      {!bare && bIn > 0 && (
        <div style={{ opacity: bIn }}>
          <Hand t={t} at={T.botIn} n="lb_b" top={604} left={560} h={40} color="white" />
          <Hand t={t} at={T.botIn} n="d0" top={650} left={560} h={70} color="butter" maxW={440} />
        </div>
      )}
    </AbsoluteFill>
  );
};

/** ② 막힘 · 재미 — 결제 직전, 「사도 괜찮겠지?」를 보내며 몽글이가 기대에 차 웃는다(Omni o_happy 가까이 · 첫 칸이 o_open이라 구도를 바꿈). */
const Open: React.FC = () => {
  const t = useT(T.open);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_happy.mp4" from={0.45} zoom={1.2 + 0.04 * interpolate(t, [T.open, T.before], [0, 1], clamp)} ox={420} oy={0} />
      <TopShade solid={140} fade={620} o={0.55} />
      <Hand t={t} at={T.open + 0.1} n="s1" top={282} h={104} color="white" center maxW={860} />
      <Hand t={t} at={T.ask} n="s2" top={400} h={124} color="butter" center maxW={900} />
    </AbsoluteFill>
  );
};

/** ③ 전 — 쓰임 없이 「이거 사도 괜찮겠지?」를 보낸 답(A0c) 실제 화면. 말풍선 → 「무난한 선택」 → 「1.95kg … 가벼운 편」. */
const Before: React.FC = () => {
  const t = useT(T.before);
  const A = IMG.a1;
  const W = 870;
  const k = W / A.w;
  // 보이는 띠: 처음엔 말풍선부터(y 0), 「무난한」에 결론 줄로, 「가벼운」에 1.95kg 줄로 내려간다
  const dy = interpolate(t, [T.before, T.fine - 0.35, T.fine, T.light - 0.3, T.light], [0, 0, 600, 600, 640], { ...clamp, easing: IN_OUT });
  const visH = 860;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Hand t={t} at={T.before + 0.05} n="lb_a" top={286} h={92} color="white" out={T.fine} />
      <Hand t={t} at={T.fine} n="b1" top={278} h={108} color="white" />
      <Hand t={t} at={T.light} n="b2" top={400} h={118} color="butter" />
      <div style={{ position: 'absolute', left: 50, top: 560 + (1 - appear(t, T.before, 0.25)) * 36, opacity: appear(t, T.before, 0.25), width: W, height: visH, overflow: 'hidden', borderRadius: 26, backgroundColor: '#1f1e1d', boxShadow: '0 16px 44px rgba(0,0,0,0.5)' }}>
        <div style={{ position: 'absolute', left: 0, top: -dy * k, width: W }}>
          <Shot2D src="a1.png" iw={A.w} y0={0} y1={A.h} w={W} radius={0} boxes={[[A.ask, appear(t, T.before + 0.3) * interpolate(t, [T.fine - 0.4, T.fine - 0.2], [1, 0], clamp)], [A.concl1, appear(t, T.fine)], [A.concl2, appear(t, T.fine)], [A.light, appear(t, T.light)]]} style={{ left: 0, top: 0, boxShadow: 'none' }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** ③-2 신남 — 「무난」에 몽글이가 신나 뛴다(Omni o_happyb — o_happy보다 뜀이 높다). */
const Happy: React.FC = () => {
  const t = useT(T.happy);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_happyb.mp4" from={0.3} zoom={1.2 + 0.03 * interpolate(t, [T.happy, T.send], [0, 1], clamp)} ox={420} oy={0} />
    </AbsoluteFill>
  );
};

/** ④ 한 줄 — 같은 상품 화면에 쓰임 · 예산을 붙이고 「이거 사지 말아야 할 이유 세 개만 말해 줘.」(B4 보내기 직전 입력 칸). */
const Send: React.FC = () => {
  const t = useT(T.send);
  const S = IMG.send;
  const W = 870;
  const pIn = appear(t, T.send - 0.2, 0.2); // 첫 장(10.0초)부터 카드가 서 있다(이해 시험 r1 sonnet 「10초 베이지 빈 화면」)
  const zoom = 1 + 0.03 * interpolate(t, [T.send, T.after], [0, 1], clamp) + 0.04 * interpolate(t, [T.line - 0.1, T.line + 0.5], [0, 1], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={-1} n="lb_b" top={286} h={96} out={T.line} />
      <Hand t={t} at={T.line} n="c1" top={278} h={104} />
      <Hand t={t} at={T.line + 0.3} n="c2" top={396} h={118} />
      <div style={{ position: 'absolute', left: 50, top: 560 + (1 - pIn) * 36, opacity: pIn, transform: `scale(${zoom})`, transformOrigin: `${500}px 0px` }}>
        <Shot2D src="send.png" iw={S.w} y0={0} y1={S.h} w={W} boxes={[[S.usage, appear(t, T.usage) * interpolate(t, [T.line - 0.2, T.line], [1, 0.35], clamp)], [S.budget, appear(t, T.budget) * interpolate(t, [T.line - 0.2, T.line], [1, 0.35], clamp)], [S.line3, appear(t, T.line)], [S.line4, appear(t, T.line)]]} style={{ left: 0, top: 0 }} />
      </div>
      <Hand t={t} at={T.usage + 0.1} n="c3" top={1336} h={54} maxW={820} />
    </AbsoluteFill>
  );
};

/** ⑤ 후 — 받은 답(B4) 실제 화면: 「1. 예산을 47만 원 넘깁니다」 → 「2. 쓰지 않을 RTX 5050에 돈을 냅니다」. */
const After: React.FC = () => {
  const t = useT(T.after);
  const B = IMG.b1;
  const W = 870;
  const pIn = appear(t, T.after, 0.25);
  return (
    <AbsoluteFill style={{ backgroundColor: INK, transform: `scale(${1 + 0.03 * interpolate(t, [T.after, T.freeze], [0, 1], clamp)})`, transformOrigin: '540px 760px' }}>
      <Hand t={t} at={T.won} n="d1" top={270} h={136} color="butter" />
      <Hand t={t} at={T.gpu} n="d2" top={420} h={104} color="white" maxW={860} />
      <Shot2D src="b1.png" iw={B.w} y0={0} y1={1090} w={W} boxes={[[B.h1, appear(t, T.won)], [B.h2, appear(t, T.gpu)]]} style={{ left: 50, top: 556 + (1 - pIn) * 36, opacity: pIn }} />
    </AbsoluteFill>
  );
};

/** ⑥ 굳음 — 47만 원에 몽글이가 굳는다(Omni o_freeze). */
const Freeze: React.FC = () => {
  const t = useT(T.freeze);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_freeze.mp4" from={0.8} zoom={1.2 + 0.05 * interpolate(t, [T.freeze, T.same], [0, 1], clamp)} ox={420} oy={0} />
    </AbsoluteFill>
  );
};

/** ⑦ 반전 — 같은 1.95kg(상품 화면)을 두고, 쓰임 없이 물은 답은 「가벼운 편」, 쓰임 붙여 물은 답은 「카페에 들고 다니기에 불편합니다」. */
const Same: React.FC = () => {
  const t = useT(T.same);
  const P = IMG.product, A = IMG.a1, B = IMG.b1;
  const W = 870;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.same + 0.05} n="e1" top={278} h={112} />
      <Shot2D src="product.png" iw={P.w} y0={150} y1={880} w={600} dark={false} boxes={[[P.kg, appear(t, T.same + 0.35)]]} style={{ left: 240, top: 410 + (1 - appear(t, T.same, 0.25)) * 30, opacity: appear(t, T.same, 0.25) }} />
      <div style={{ opacity: appear(t, T.saysLight - 0.35, 0.25) }}>
        <Hand t={t} at={-1} n="lb_a" top={776} left={LEFT - 6} h={48} />
        <Shot2D src="a1.png" iw={A.w} y0={1424} y1={1512} w={W} boxes={[[A.light, appear(t, T.saysLight)]]} style={{ left: 50, top: 834 }} />
        <Hand t={t} at={T.saysLight} n="e2" top={914} left={LEFT - 6} h={88} />
      </div>
      <div style={{ opacity: appear(t, T.saysHeavy - 0.35, 0.25) }}>
        <Hand t={t} at={-1} n="lb_b" top={1034} left={LEFT - 6} h={48} />
        <Shot2D src="b1.png" iw={B.w} y0={815} y1={905} w={W} boxes={[[B.h3, appear(t, T.saysHeavy)]]} style={{ left: 50, top: 1092 }} />
        <Hand t={t} at={T.saysHeavy} n="e3" top={1172} left={LEFT - 6} h={96} />
      </div>
    </AbsoluteFill>
  );
};

/** ⑧ 결제 멈춤 — 몽글이가 휴대폰 옆에서 단호한 얼굴로 고개를 젓는다(Omni o_block2b 0.45초부터 — o_block · o_block2는 몸에서 팔 같은 대롱이 자라 버림). */
const Block: React.FC = () => {
  const t = useT(T.block);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_block2b.mp4" from={0.45} zoom={1.38 + 0.04 * interpolate(t, [T.block, T.again], [0, 1], clamp)} ox={430} oy={1080} />
      <TopShade solid={140} fade={620} o={0.55} />
      <Hand t={t} at={T.stop} n="f1" top={300} h={150} color="butter" center maxW={820} />
    </AbsoluteFill>
  );
};

/** 「이거 사지 말아야 할 이유 세 개만 말해 줘.」 — 입력 칸 캡처(send.png)의 셋째 줄 끝 조각과 넷째 줄 앞 조각을 한 줄로 잇고 버터 테를 두른다. */
const SentLine: React.FC<{ p: number; top: number }> = ({ p, top }) => {
  const S = IMG.send;
  // 글자 끝(셋째 줄 「말」 1125px)과 시작(넷째 줄 「아」 55px)에 맞춰 오려 「말아야」 사이에 빈칸이 끼지 않게 한다
  const a: R = { x: 881, y: S.line3.y, w: 250, h: S.line3.h }, b: R = { x: 51, y: S.line4.y, w: 566, h: S.line4.h };
  const k = 820 / (a.w + b.w); // 오른쪽 안전선(920px) 안 — 글은 74~894px
  const h = Math.max(a.h, b.h) * k;
  const piece = (r: R, left: number) => (
    <div style={{ position: 'absolute', left, top: 0, width: r.w * k, height: h, overflow: 'hidden' }}>
      <Img src={staticFile('img/send.png')} style={{ position: 'absolute', left: -r.x * k, top: -r.y * k, width: S.w * k, display: 'block' }} />
    </div>
  );
  return (
    <div style={{ position: 'absolute', left: 50, top, padding: '20px 24px', backgroundColor: '#303030', borderRadius: 24, opacity: p, boxShadow: '0 10px 26px rgba(0,0,0,0.3)' }}>
      <div style={{ position: 'relative', width: 820, height: h }}>
        {piece(a, 0)}
        {piece(b, a.w * k)}
        <div style={{ position: 'absolute', left: -12, top: -12, width: 844, height: h + 24, border: `7px solid ${BUTTER}`, borderRadius: 16, opacity: p, transform: `scale(${1.04 - 0.04 * p})` }} />
      </div>
    </div>
  );
};

/** ⑩ 자료 안내 — 할 일 하나 「사지 말아야 할 / 이유 세 개만」을 제목 크기로, 아래에 실제로 보낸 그 줄(B4 입력 칸)과
 *  「댓글에 「말려」 / PDF로 드려요」(게시글판 「게시글 주소에서 / PDF로 받으세요」) · 자료 PDF 첫 장 작은 그림.
 *  이해 시험 r1 셋 다 「끝이 흐지부지」 · 「PDF 글씨가 작다」, 둘이 「요청문 틀 · 댓글에 말려가 무슨 뜻인지」로 바꿨다. */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT(T.cta);
  const post = ending === 'post';
  const lineIn = appear(t, T.cta + 0.2, 0.25);
  const pdfAt = post ? TG.pdf : T.pdf;
  const pdfIn = appear(t, pdfAt - 0.1, 0.25);
  const PW = 250, PH = (PW * 1920) / 1080;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.cta + 0.03} n="c1" top={278} h={104} />
      <Hand t={t} at={T.cta + 0.03} n="c2" top={392} h={136} />
      {/* 실제로 보낸 그 줄 — B4 입력 칸에서 「이거 사지 말」 · 「아야 할 이유 세 개만 말해 줘.」 두 조각만 오려 한 줄로 크게 잇는다
          (최종 확인 12-04 작은 흠 「띠가 문장 가운데부터 잘려 보인다」 · 「캡처 글이 작다」). 글은 캡처 그대로다. */}
      <SentLine p={lineIn} top={572 + (1 - lineIn) * 24} />
      <Hand t={t} at={post ? TG.word : T.word - 0.35} n={post ? 'pg1' : 'dm1'} top={770} h={106} maxW={600} />
      <Hand t={t} at={pdfAt} n={post ? 'pg2' : 'dm2'} top={900} h={96} maxW={600} />
      <div style={{ position: 'absolute', left: 636, top: 760 + (1 - pdfIn) * 30, width: PW, height: PH * 0.62, opacity: pdfIn, borderRadius: 16, overflow: 'hidden', boxShadow: '0 14px 36px rgba(60,40,0,0.32)', transform: `rotate(${3 * pdfIn}deg)` }}>
        <Img src={staticFile('img/pdf1.png')} style={{ position: 'absolute', left: 0, top: -PH * 0.065, width: PW, height: PH, display: 'block' }} />
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>{el}</Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [0, 0.4], [0.4, 1], clamp);
    const tail = interpolate(s, [end - 0.3, end + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.open, '결과 전후 · 두 답', <HookOpen />)}
      {seq(T.open, T.before, '막힘 · 사도 괜찮겠지', <Open />)}
      {seq(T.before, T.happy, '전 · 사도 괜찮겠지', <Before />)}
      {seq(T.happy, T.send, '신남 · 몽글이', <Happy />)}
      {seq(T.send, T.after, '한 줄 · 쓰임 붙여 이유 세 개만', <Send />)}
      {seq(T.after, T.freeze, '후 · 47만 원', <After />)}
      {seq(T.freeze, T.same, '굳음 · 몽글이', <Freeze />)}
      {seq(T.same, T.block, '반전 · 같은 1.95kg', <Same />)}
      {seq(T.block, T.again, '결제 멈춤 · 몽글이', <Block />)}
      {seq(T.again, T.cta, '전후 다시', <Hook again />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      {/* 엔딩 첫 장이 빈 검정이라 자료 칸을 그 위에 0.2초 더 두고 넘긴다(Y100 · Y103과 같다) */}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>

      {bgm && (
        <Sequence from={F(BGM.from)} name="배경음">
          <Audio src={staticFile(BGM.file)} volume={(f: number) => bgmVol(f + F(BGM.from))} />
        </Sequence>
      )}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {voice &&
        sfx.map((x, i) => (
          <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
            <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};

/** 핵심 장면만(장면 심사용) — 같은 노트북에 물은 두 답이 정반대(「무난한 선택」 ↔ 「예산을 47만 원 넘깁니다」) → 결제 직전 몽글이. 소리째.
 *  이 장면은 ⑨ 전후 다시(끝 앞)에서 한 번 더 온다. */
export const SCENE_A = 0;
export const SCENE_B = T.open + 2.0;
export const SCENE_LEN = SCENE_B - SCENE_A;
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: INK }}>
    <Sequence from={-F(SCENE_A)} name="본편 한 구간">
      <Film bgm voice />
    </Sequence>
  </AbsoluteFill>
);
