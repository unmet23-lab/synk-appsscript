// synkbrief B99 「잠금화면에서 강아지 귀가 잘린다 — 사진 한 장, 위를 넉넉히 이어 그려 꽉 차게」 본편 — 수요 장부 synkbrief 2(사진 한 장 + 짧은 한 줄).
// 12-04 개편 축 ① 1초 시각 전후: 0프레임부터 잠금화면(귀 끝 잘림 · 시계가 눈), 0.9초부터 같은 화면에서 사진이 물러나며 위로 이어진 귀 · 빈 벽이 드러난다.
// 결(장부 머리말 「화면 결」): 판(잠금화면 · 받은 사진)을 아래에, 위에는 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 더하지 않는다.
// 결과 사진은 2026-12-13 GPT 그림에 실제로 보내 받은 W1~W3이다. 보낸 사진이 받은 사진 안 어디에 그대로 남았는지 재어(일치 0.983~0.986)
// 그 자리 · 배율로 두 사진을 겹쳐 「물러나며 이어짐」을 만든다 — 받은 사진은 손으로 고치지 않는다(자르기 · 크기만).
// 본보기: synkbrief_안경테_20261211(B95)의 큰 글 · 위 작은 줄 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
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
const TEXT_TOP = 332;
const TAG_TOP = 300;
const MASTER = 0.8;
const img = (n: string) => staticFile(`img/${n}.png`);
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.94) 0px, rgba(${SHADE},0.9) 520px, rgba(${SHADE},0.55) ${Math.round(520 + (h - 520) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number }> = ({ h = 640 }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: TOP_SHADE(h), zIndex: 3 }} />;

// ── 사진 ── 보낸 사진(before 1024 × 1280) · 받은 사진(w1~w3 852 × 1846 = 잠금화면 비율 9:19.5)
const BW = 1024;
const BH = 1280;
type After = { W: number; H: number; ox: number; oy: number; sc: number };
// 받은 사진 안에서 보낸 사진이 놓인 자리 · 배율(2026-12-13 맞춤 재기 — .tmp/b99/match.py, 일치 0.983 · 0.986 · 0.985)
const AFTER: Record<string, After> = {
  w1: { W: 852, H: 1846, ox: 1.5, oy: 800.5, sc: 0.83 },
  w2: { W: 852, H: 1846, ox: -0.5, oy: 793.5, sc: 0.83 },
  w3: { W: 852, H: 1846, ox: 0.5, oy: 788.5, sc: 0.83 },
};
type Rect = { x: number; y: number; w: number; h: number };
type PV = { x: number; y: number; k: number }; // 보낸 사진의 왼쪽 위 · 배율
const mixN = (a: number, b: number, p: number) => a + (b - a) * p;
const mixPV = (a: PV, b: PV, p: number): PV => ({ x: mixN(a.x, b.x, p), y: mixN(a.y, b.y, p), k: mixN(a.k, b.k, p) });
// 보낸 사진이 칸을 가득 채우는 자리(잠금화면에 그대로 넣었을 때)
const coverPV = (c: Rect): PV => {
  const k = Math.max(c.w / BW, c.h / BH);
  return { x: c.x + (c.w - BW * k) / 2, y: c.y + (c.h - BH * k) / 2, k };
};
// 받은 사진이 칸 폭에 맞을 때 그 안의 보낸 사진 자리
const afterPV = (a: After, c: Rect): PV => {
  const ka = c.w / a.W;
  return { x: c.x + a.ox * ka, y: c.y + a.oy * ka, k: a.sc * ka };
};
// 칸 c 안에 받은 사진을, 보낸 사진이 pv에 오도록 깔고 그 위에 보낸 사진을 bo만큼 겹친다(둘이 같은 자리라 이음이 보이지 않는다)
const Grow: React.FC<{ c: Rect; pv: PV; aft: string; bo: number; radius?: number; children?: React.ReactNode }> = ({ c, pv, aft, bo, radius = 0, children }) => {
  const a = AFTER[aft];
  const kA = pv.k / a.sc;
  const ax = pv.x - a.ox * kA;
  const ay = pv.y - a.oy * kA;
  return (
    <div style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, overflow: 'hidden', borderRadius: radius, background: '#000' }}>
      <Img src={img(aft)} style={{ position: 'absolute', left: ax - c.x, top: ay - c.y, width: a.W * kA, height: a.H * kA }} />
      {bo > 0 ? <Img src={img('before')} style={{ position: 'absolute', left: pv.x - c.x, top: pv.y - c.y, width: BW * pv.k, height: BH * pv.k, opacity: bo }} /> : null}
      {children}
    </div>
  );
};

// ── 휴대폰 잠금화면 ── 화면 560 × 1213(9:19.5). 날짜 · 시계는 흔한 모양으로 우리가 그렸다(특정 휴대폰 화면 아님)
const SCREEN: Rect = { x: 260, y: 600, w: 560, h: 1213 };
const LockText: React.FC<{ c: Rect; opacity?: number; dy?: number; scale?: number }> = ({ c, opacity = 1, dy = 0, scale = 1 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: c.w, height: c.h, opacity }}>
    <div style={{ position: 'absolute', left: 0, width: c.w, top: c.h * 0.145, textAlign: 'center', fontFamily: KO, fontWeight: 600, fontSize: 30 * (c.w / 560), color: '#fff', textShadow: '0 1px 8px rgba(0,0,0,0.35)' }}>12월 17일 목요일</div>
    <div style={{ position: 'absolute', left: 0, width: c.w, top: c.h * 0.178, textAlign: 'center', fontFamily: KO, fontWeight: 600, fontSize: 158 * (c.w / 560), lineHeight: 1, letterSpacing: '-0.02em', color: '#fff', textShadow: '0 2px 14px rgba(0,0,0,0.3)', transform: `translateY(${dy}px) scale(${scale})`, transformOrigin: '50% 50%' }}>21:00</div>
  </div>
);
type ClockMode = 'on' | 'off' | { at: number; thud: number };
const Phone: React.FC<{ from: number; aft: string; grow?: [number, number]; back?: [number, number]; start?: 0 | 1; clock?: ClockMode; c?: Rect; drift?: number; push?: [number, number, number] }> = ({ from, aft, grow, back, start = 0, clock = 'on', c = SCREEN, drift = 0.012, push }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  let p = grow ? interpolate(t, grow, [0, 1], { ...clamp, easing: EASE_IO }) : start;
  if (back) p *= 1 - interpolate(t, back, [0, 1], { ...clamp, easing: EASE_IO });
  const pv = mixPV(coverPV(c), afterPV(AFTER[aft], c), p);
  const bo = interpolate(p, [0, 0.35], [1, 0], clamp);
  let co = 1;
  let cdy = 0;
  let cs = 1;
  if (clock === 'off') co = 0;
  else if (typeof clock === 'object') {
    co = interpolate(t, [clock.at - 0.05, clock.at + 0.2], [0, 1], clamp);
    cdy = interpolate(t, [clock.at - 0.05, clock.thud], [-24, 0], { ...clamp, easing: Easing.bezier(0.55, 0, 0.9, 0.6) });
    cs = 1 + 0.05 * interpolate(t, [clock.thud, clock.thud + 0.06, clock.thud + 0.3], [0, 1, 0], clamp);
  }
  // push = [시작, 끝, 더 키움] — 물러난 뒤 얼굴 · 빈 벽 쪽으로 천천히 다가간다(12-13 검사 「2.0~4.0초 거의 멈춤」)
  const g = (1 + (f / FPS) * drift) * (push ? 1 + push[2] * interpolate(t, [push[0], push[1]], [0, 1], { ...clamp, easing: EASE_IO }) : 1);
  const enter = interpolate(f, [0, 8], [1.03, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ transform: `scale(${g * enter})`, transformOrigin: `540px ${c.y + c.h * (push ? 0.32 : 0.5)}px` }}>
      <div style={{ position: 'absolute', left: c.x - 16, top: c.y - 16, width: c.w + 32, height: c.h + 32, borderRadius: 86, background: '#111', boxShadow: '0 30px 90px rgba(0,0,0,0.6), inset 0 0 0 2px #2a2a2a' }} />
      <Grow c={c} pv={pv} aft={aft} bo={bo} radius={70}>
        {grow && t > grow[0] && t < grow[1] + 0.6 ? <div style={{ position: 'absolute', left: 0, top: pv.y - c.y - 3, width: c.w, height: 6, background: 'rgba(255,255,255,0.92)', opacity: interpolate(t, [grow[0], grow[0] + 0.1, grow[1] + 0.3, grow[1] + 0.6], [0, 1, 1, 0], clamp) }} /> : null}
        <LockText c={c} opacity={co} dy={cdy} scale={cs} />
        <div style={{ position: 'absolute', left: c.w / 2 - 60, top: 22, width: 120, height: 34, borderRadius: 17, background: '#000' }} />
      </Grow>
    </AbsoluteFill>
  );
};

// 보낸 사진과 한 줄 — 「위를」에 사진 위 가장자리가 살짝 들린다(그 사이는 아직 빈 칸)
const Request: React.FC<{ from: number; lift: number }> = ({ from, lift }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const w = 820;
  const k = w / BW;
  const h = BH * k;
  const x = (1080 - w) / 2;
  const y = 760 + interpolate(f, [0, 10], [90, 0], { ...clamp, easing: EASE_OUT }) - (f / FPS) * 14;
  const zoom = 1 + (f / FPS) * 0.06;
  const up = 110 * interpolate(t, [lift - 0.05, lift + 0.5], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Img src={img('before')} style={{ position: 'absolute', left: -120 - (f / FPS) * 30, top: 380, width: 1320, height: 1650, filter: 'blur(40px)', opacity: 0.3 }} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: '540px 1200px' }}>
      <div style={{ position: 'absolute', left: x, top: y - up, width: w, height: up, borderRadius: '30px 30px 0 0', background: 'rgba(255,255,255,0.06)', borderTop: up > 2 ? '6px solid rgba(255,255,255,0.9)' : 'none' }} />
      <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden', borderRadius: up > 2 ? '0 0 30px 30px' : 30, boxShadow: '0 18px 60px rgba(0,0,0,0.55)' }}>
        <Img src={img('before')} style={{ width: w, height: h }} />
      </div>
      </div>
      <TopShade h={700} />
    </AbsoluteFill>
  );
};

// 잠금화면 크기 빈 칸 — 보낸 사진을 잠금화면 비율 칸의 아래에 두고, 「위를 넉넉히」에 빈 칸 윗선이 위로 올라가며 열린다
// (받은 사진 W1 안에서 보낸 사진이 놓인 자리 그대로 — 다음 칸 GrowUp이 이 빈 칸을 채운다). 빈 칸에는 그림을 그려 넣지 않는다.
const FrameUp: React.FC<{ from: number; lift: number }> = ({ from, lift }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const a = AFTER.w1;
  const h1 = 1920 - 560 - 20;
  const w1 = a.W * (h1 / a.H);
  const c1: Rect = { x: (1080 - w1) / 2, y: 560, w: w1, h: h1 };
  const pv = afterPV(a, c1);
  const ph = BH * pv.k;
  const open = interpolate(t, [lift - 0.05, lift + 0.9], [0.08, 1], { ...clamp, easing: EASE_IO });
  const topY = pv.y - (pv.y - c1.y) * open;
  const enter = interpolate(f, [0, 9], [0, 1], { ...clamp, easing: EASE_OUT });
  const g = 1 + (f / FPS) * 0.04;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `scale(${g})`, transformOrigin: '540px 1300px' }}>
      <div style={{ position: 'absolute', left: c1.x, top: topY, width: c1.w, height: pv.y - topY + 4, borderRadius: '28px 28px 0 0', background: 'rgba(255,255,255,0.07)', borderTop: '6px solid rgba(255,255,255,0.92)', borderLeft: '2px solid rgba(255,255,255,0.28)', borderRight: '2px solid rgba(255,255,255,0.28)', opacity: enter }} />
      <div style={{ position: 'absolute', left: pv.x, top: pv.y + (1 - enter) * 60, width: BW * pv.k, height: ph, overflow: 'hidden', borderRadius: '0 0 28px 28px', boxShadow: '0 18px 60px rgba(0,0,0,0.55)' }}>
        <Img src={img('before')} style={{ width: BW * pv.k, height: ph }} />
      </div>
      <TopShade h={620} />
    </AbsoluteFill>
  );
};

// 끝 — 잠금화면 전(보낸 사진 그대로 · 시계가 눈)과 후(받은 사진 W2 · 시계는 빈 벽)를 휴대폰 두 대로 나란히. 오른쪽은 왼쪽과 같은 화면에서 물러나며 바뀐다
const LEFT_C: Rect = { x: 110, y: 720, w: 400, h: 866 }; // 오른쪽 휴대폰의 시계가 오른쪽 단추 자리(920px)에 들지 않게(12-13 검사)
const RIGHT_C: Rect = { x: 550, y: 720, w: 400, h: 866 };
const MiniPhone: React.FC<{ c: Rect; aft: string; p: number }> = ({ c, aft, p }) => (
  <>
    <div style={{ position: 'absolute', left: c.x - 12, top: c.y - 12, width: c.w + 24, height: c.h + 24, borderRadius: 68, background: '#111', boxShadow: '0 24px 70px rgba(0,0,0,0.6), inset 0 0 0 2px #2a2a2a' }} />
    <Grow c={c} pv={mixPV(coverPV(c), afterPV(AFTER[aft], c), p)} aft={aft} bo={interpolate(p, [0, 0.35], [1, 0], clamp)} radius={56}>
      <LockText c={c} />
      <div style={{ position: 'absolute', left: c.w / 2 - 48, top: 18, width: 96, height: 27, borderRadius: 14, background: '#000' }} />
    </Grow>
  </>
);
const TwoPhones: React.FC<{ from: number; grow: [number, number] }> = ({ from, grow }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, grow, [0, 1], { ...clamp, easing: EASE_IO });
  const inL = interpolate(f, [0, 8], [0, 1], { ...clamp, easing: EASE_OUT });
  const inR = interpolate(f, [3, 11], [0, 1], { ...clamp, easing: EASE_OUT });
  const g = 1 + (f / FPS) * 0.035;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `scale(${g})`, transformOrigin: '540px 1180px' }}>
      <div style={{ position: 'absolute', inset: 0, opacity: inL, transform: `translateX(${(1 - inL) * -60}px)` }}><MiniPhone c={LEFT_C} aft="w2" p={0} /></div>
      <div style={{ position: 'absolute', inset: 0, opacity: inR, transform: `translateX(${(1 - inR) * 60}px)` }}><MiniPhone c={RIGHT_C} aft="w2" p={p} /></div>
      <TopShade h={640} />
    </AbsoluteFill>
  );
};

// 앞 칸(FrameUp)이 연 잠금화면 비율 빈 칸을, 받은 사진이 보낸 사진 윗선에서 위로 채워 올라간다(이어 그린 귀 끝 · 빈 벽). 보낸 사진 자리는 그대로
const GrowUp: React.FC<{ from: number; aft: string; grow: [number, number] }> = ({ from, aft, grow }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const a = AFTER[aft];
  const h1 = 1920 - 560 - 20;
  const w1 = a.W * (h1 / a.H);
  const c1: Rect = { x: (1080 - w1) / 2, y: 560, w: w1, h: h1 };
  const pv = afterPV(a, c1);
  const p = interpolate(t, grow, [0, 1], { ...clamp, easing: EASE_IO });
  const clip = (pv.y - c1.y) * (1 - p);
  const g = (1 + (f / FPS) * 0.04) * (1 + 0.02 * p);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `scale(${g})`, transformOrigin: '540px 1300px' }}>
      <div style={{ position: 'absolute', left: c1.x, top: c1.y, width: c1.w, height: pv.y - c1.y + 4, borderRadius: '28px 28px 0 0', background: 'rgba(255,255,255,0.07)', borderTop: '6px solid rgba(255,255,255,0.92)', borderLeft: '2px solid rgba(255,255,255,0.28)', borderRight: '2px solid rgba(255,255,255,0.28)', opacity: 1 - p }} />
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(${c1.y + clip}px 0 0 0)` }}>
        <Grow c={c1} pv={pv} aft={aft} bo={1} radius={28} />
      </div>
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: c1.x, top: c1.y + clip - 3, width: c1.w, height: 6, background: 'rgba(255,255,255,0.92)' }} /> : null}
      <TopShade h={620} />
    </AbsoluteFill>
  );
};

// 새로 세 번 받은 사진 — 같은 크기로 나란히, 말에 맞춰 하나씩
const SmallLabel: React.FC<{ children: React.ReactNode; left: number; top: number }> = ({ children, left, top }) => (
  <div style={{ position: 'absolute', left, top, fontFamily: KO, fontWeight: 800, fontSize: 42, color: '#fff', letterSpacing: '-0.02em', textShadow: '0 2px 12px rgba(0,0,0,0.7)', whiteSpace: 'nowrap' }}>{children}</div>
);
const Three: React.FC<{ from: number; ins: number[] }> = ({ from, ins }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const w = 320;
  const h = Math.round((w * 1846) / 852);
  const gap = 20;
  const left = (1080 - (w * 3 + gap * 2)) / 2;
  const top = 800;
  const g = 1 + (f / FPS) * 0.012;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `scale(${g})`, transformOrigin: '540px 1150px' }}>
      {['w1', 'w2', 'w3'].map((n, i) => {
        const p = i === 0 ? 1 : interpolate(t, [ins[i] - 0.1, ins[i] + 0.2], [0, 1], { ...clamp, easing: EASE_OUT });
        const blink = interpolate(t, [ins[i], ins[i] + 0.05, ins[i] + 0.2], [0, 1, 0], clamp);
        const x = left + i * (w + gap);
        return (
          <div key={n} style={{ opacity: p, transform: `translateY(${(1 - p) * 40}px)` }}>
            <div style={{ position: 'absolute', left: x, top, width: w, height: h, overflow: 'hidden', borderRadius: 26 }}>
              <Img src={img(n)} style={{ width: w, height: h }} />
              <div style={{ position: 'absolute', inset: 0, background: `rgba(255,255,255,${0.18 * blink})` }} />
            </div>
            <SmallLabel left={x + 22} top={top + 20}>{i + 1}번째</SmallLabel>
          </div>
        );
      })}
      <TopShade h={680} />
    </AbsoluteFill>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「영상 아래 글」로 안내한다
const CTA_PROMPT = ['“강아지는 그대로 두고, 시계 들어갈 자리가', '생기게 위를 넉넉히 이어 그려서', '휴대폰 잠금화면 크기로 만들어 줘.”'];
const MINI: Rect = { x: 400, y: 1010, w: 300, h: 650 };
const CtaPart: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: 84, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  const enter = 1;
  const p = interpolate(f / FPS, [0.4, 1.2], [0, 1], { ...clamp, easing: EASE_IO });
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <p style={{ position: 'absolute', left: 84, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>따라 하는 AI</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.02})`, transformOrigin: '84px 600px' }}>
        <div style={line(420, 80, rise(2))}>복사할 문장은,</div>
        <div style={line(420 + 92, 80, rise(8))}><span style={{ color: BUTTER }}>영상 아래 글</span>에</div>
        <div style={line(420 + 184, 80, rise(14))}>그대로 있어요</div>
        <div style={{ ...line(760, 38, rise(18)), fontWeight: 700, lineHeight: 1.34, opacity: 0.95 * (rise(18).opacity as number) }}>
          {CTA_PROMPT.map((l, j) => <div key={j}>{l}</div>)}
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 0, ...rise(4) }}>
        <div style={{ position: 'absolute', left: MINI.x - 9, top: MINI.y - 9, width: MINI.w + 18, height: MINI.h + 18, borderRadius: 50, background: '#1a1a1a' }} />
        <Grow c={MINI} pv={mixPV(coverPV(MINI), afterPV(AFTER.w1, MINI), p)} aft="w1" bo={interpolate(p, [0, 0.35], [1, 0], clamp)} radius={42}>
          <LockText c={MINI} />
        </Grow>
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

const Back: React.FC = () => <AbsoluteFill style={{ background: BG }} />;

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    {/* 훅 — 0프레임에 잠금화면(귀 끝 잘림 · 시계가 눈), 0.9초부터 사진이 물러나며 위로 이어진 귀 · 빈 벽, 「시계가 눈을」에 다시 처음 화면 */}
    <Seq a={S.a} b={S.b}><Back /><Phone from={S.a} aft="w1" grow={S.aGrow} push={[1.7, 4.1, 0.16]} /><TopShade h={640} /></Seq>
    <Seq a={S.b} b={S.b2}><Request from={S.b} lift={99} /></Seq>
    <Seq a={S.b2} b={S.c}><FrameUp from={S.b2} lift={S.bLift} /></Seq>
    {/* 받은 사진(원본 뼈대 7.8초 결과 자리) — 보낸 사진 자리에서 칸이 위로 커지며 귀 끝 · 빈 벽이 드러난다 */}
    <Seq a={S.c} b={S.d}><GrowUp from={S.c} aft="w1" grow={S.cGrow} /></Seq>
    <Seq a={S.d} b={S.e}><Three from={S.d} ins={S.dIn} /></Seq>
    {/* 다시 잠금화면 — 「시계는」에 시계가 위에서 내려와 빈 벽에 쿵 */}
    <Seq a={S.e} b={S.f}><Back /><Phone from={S.e} aft="w1" start={1} clock={{ at: S.eClock, thud: S.eThud }} /><TopShade h={640} /></Seq>
    {/* 끝 — 가장 센 장면(잠금화면 전 → 후)을 휴대폰 두 대로 나란히, 다른 판(W2)으로 */}
    <Seq a={S.f} b={CTA_FROM}><TwoPhones from={S.f} grow={S.fGrow} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5초): 잠금화면(귀 잘림 · 시계가 눈) → 사진이 물러나며 위로 이어짐 → 시계가 빠졌다가 빈 벽에 쿵
export const Scene: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Phone from={0} aft="w1" grow={SCENE.grow} drift={0.02} />
      <TopShade h={640} />
      <TagLine b="잠금화면" i="찍은 사진 그대로" />
      <BigBlock lines={['잠금화면 강아지,', '[시계가 눈을] 가렸다']} at={[0, 0]} size={100} from={0} />
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.1, 0.15, 0.15, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.grow[0] - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.thud - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.22 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 사진을 넣은 잠금화면
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Phone from={0} aft="w1" start={1} />
    <TopShade h={640} />
    <TagLine b="ChatGPT 그림" i="사진 한 장과 한 줄" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>잠금화면 강아지,</div>
      <div><span style={{ color: BUTTER }}>귀 끝까지</span> 꽉 차게</div>
    </div>
  </AbsoluteFill>
);
