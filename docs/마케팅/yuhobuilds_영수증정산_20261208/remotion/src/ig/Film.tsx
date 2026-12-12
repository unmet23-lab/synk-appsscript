// yuhobuilds Y107 「사이다 한 잔인데 똑같이 54,000원? — 영수증 세 장, 클로드에 각자 얼마」 본편.
// 화면 결: 장면 위 그늘 + 큰 흰 글자(SUIT) · 버터 한 곳(장부 머리말 「화면 결」). 영수증은 예시 영수증을 사진처럼 기울인 판(public/receipt), 숫자는 새 대화 세 번의 답 그대로.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending } from '../lib/Ending';
import { BGM, END, LEN, LEN_POST, SFX, SFX_END, SPLIT, T, TG, TOTAL_WON, VO } from './timeline';

export const FPS = 30;
const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const SCENE_LEN = 5.2;

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const GREY = '#A9A9A9';
const MASTER = 1;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const OUT = Easing.bezier(0.22, 1, 0.36, 1);
const IO = Easing.bezier(0.45, 0, 0.55, 1);
const won = (n: number) => n.toLocaleString('ko-KR');

/** Flow Omni 판을 받은 칸만 true(public/vid/<칸>.mp4). false면 같은 시작 그림을 움직여 쓴다. */
const VID: Record<'s1' | 's2' | 's3', boolean> = { s1: true, s2: true, s3: true };
/** 칸마다 넣은 판 파일(public/vid/<파일>.mp4) — 12-10 고침: s1 · s2는 입 없는 몽글 새 판 s1e · s2c */
const VID_FILE: Record<'s1' | 's2' | 's3', string> = { s1: 's1e', s2: 's2c', s3: 's3' };

type Ending_ = 'dm' | 'post';

const TimeCtx = React.createContext(0);
const useT = () => useCurrentFrame() / FPS + React.useContext(TimeCtx);

// ───────────── 공통 부품 ─────────────

/** 흐린 펠트 바탕 + 위 그늘 */
const Bg: React.FC<{ src?: string; dim?: number }> = ({ src = 'i_party3', dim = 0.4 }) => (
  <AbsoluteFill>
    <Img src={staticFile(`still/${src}.jpg`)} style={{ width: 1080, height: 1920, objectFit: 'cover', filter: `blur(28px) brightness(${dim})`, transform: 'scale(1.12)' }} />
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.78) 0%, rgba(10,10,10,0.35) 26%, rgba(10,10,10,0) 40%)' }} />
  </AbsoluteFill>
);

/** 큰 글자 한 줄 — 줄 단위 28px 올림 + 불투명도. at~to 동안 보인다. */
const Head: React.FC<{ t: number; at: number; to?: number; text: string; butter?: boolean; top?: number; size?: number }> = ({ t, at, to = 99, text, butter, top = 286, size = 104 }) => {
  const p = interpolate(t, [at, at + 0.3], [0, 1], { ...clamp, easing: OUT });
  const q = interpolate(t, [to - 0.12, to], [1, 0], clamp);
  if (t < at || t > to) return null;
  return (
    <p style={{ position: 'absolute', left: 92, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12, whiteSpace: 'nowrap', color: butter ? BUTTER : '#fff', opacity: p * q, transform: `translateY(${(1 - p) * 28}px)`, textShadow: '0 4px 24px rgba(0,0,0,0.55)' }}>
      {text}
    </p>
  );
};

/** 화면 아래(릴스 글 · 단추 자리, y 1428 밑)의 앱 글자를 덮는 그늘 */
const LowShade: React.FC<{ o?: number; from?: number }> = ({ o = 1, from = 1330 }) => (
  <AbsoluteFill style={{ opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0) 0px, rgba(10,10,10,0) ${from}px, rgba(10,10,10,0.97) 1420px, ${INK} 1920px)` }} />
);

/** 위쪽 글 자리 그늘(펠트 칸) */
const TopShade: React.FC = () => <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.62) 0%, rgba(10,10,10,0.2) 24%, rgba(10,10,10,0) 34%)' }} />;

/** 펠트 칸 — Omni 판이 있으면 영상, 없으면 시작 그림을 천천히 다가가며 박에 맞춰 통통 */
const Felt: React.FC<{ id: 's1' | 's2' | 's3'; src: string; from: number; to: number; hits?: number[]; origin?: string; push?: [number, number]; skip?: number }> = ({ id, src, from, to, hits = [], origin = '50% 55%', push = [1.04, 1.12], skip = 0 }) => {
  const t = useT();
  const s = interpolate(t, [from, to], push, clamp);
  const bump = hits.reduce((a, h) => a + interpolate(t, [h, h + 0.07, h + 0.24], [0, 1, 0], clamp), 0);
  return (
    <AbsoluteFill style={{ background: INK }}>
      {VID[id] ? (
        <OffthreadVideo src={staticFile(`vid/${VID_FILE[id]}.mp4`)} startFrom={Math.round(skip * FPS)} muted style={{ width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${1 + (s - 1) * 0.5 + bump * 0.012})`, transformOrigin: origin }} />
      ) : (
        <Img src={staticFile(`still/${src}.jpg`)} style={{ width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${s + bump * 0.015}) translateY(${-bump * 10}px)`, transformOrigin: origin }} />
      )}
      <TopShade />
    </AbsoluteFill>
  );
};

/** 영수증 사진 한 장(1240×~1900) */
const Receipt: React.FC<{ i: 1 | 2 | 3; w: number; style?: React.CSSProperties }> = ({ i, w, style }) => (
  <div style={{ position: 'absolute', width: w, borderRadius: 10, overflow: 'hidden', boxShadow: '0 30px 70px rgba(0,0,0,0.6)', ...style }}>
    <Img src={staticFile(`receipt/r${i}_사진.jpg`)} style={{ width: w, display: 'block' }} />
  </div>
);

const Check: React.FC<{ size?: number; p?: number }> = ({ size = 56, p = 1 }) => (
  <svg width={size} height={size} viewBox="0 0 44 44" style={{ opacity: p, transform: `scale(${0.6 + 0.4 * p})` }}>
    <path d="M 8 23 L 18 33 L 37 11" stroke={BUTTER} strokeWidth={6.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 「54,000 → 28,500」 — SUIT의 → 가 꺾쇠(>)처럼 보여 「크다」로 읽히므로 화살표는 SVG로 긋는다 */
const NumArrow: React.FC<{ size: number; color?: string; style?: React.CSSProperties }> = ({ size, color = BUTTER, style }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.22, whiteSpace: 'nowrap', fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', color, lineHeight: 1.1, textShadow: '0 4px 24px rgba(0,0,0,0.55)', ...style }}>
    <span style={{ color: '#fff', opacity: 0.9 }}>54,000</span>
    <svg width={size * 0.78} height={size * 0.5} viewBox="0 0 78 50">
      <path d="M 4 25 L 66 25 M 46 7 L 68 25 L 46 43" stroke={color} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span>28,500</span>
  </div>
);

// ───────────── 장면 ─────────────

/** 표 카드 자리와 머리 줄의 「첨부된 영수증」 자리(세 장이 이 자리로 줄어 들어가 표 안에 남는다) */
const CARD = { left: 92, top: 500, width: 828 };
const MINI = { x: 142, y: 528, s: 0.109, gap: 24 };
const RECEIPT_W = 440;

/** ①② 0~5.2 — 영수증 세 장이 날아 들어와 → 표 머리 줄의 작은 첨부로 줄어들며 표가 펼쳐지고 → 똑같이 54,000이 조건대로 나눈 몫으로 뒤집힌다.
 *  첫 컷 검사 v1 · v2 「영수증이 표로 접혀 들어가는 모습이 안 보임」 · 장면 심사 · 무음 시험 「첫 1.5초가 거의 멈춤」 · 이해 시험 「영수증이 한 점으로 줄어드는 뜻을 모름」으로
 *  훅과 표를 한 칸으로 합쳤다: 세 장이 0~0.45초에 아래에서 차례로 날아들고 흔들리다, 1.15~1.85초에 표 머리 줄의 작은 첨부 셋으로 줄어들며 그 사이 표가 자란다. */
const HookTable: React.FC = () => {
  const t = useT();
  const fold = interpolate(t, [T.fold - 0.1, T.fold + 0.6], [0, 1], { ...clamp, easing: IO });
  const grow = interpolate(t, [T.fold, T.fold + 0.6], [0, 1], { ...clamp, easing: OUT });
  const flip = (k: number) => interpolate(t, [T.flip + k * 0.12 + 0.1, T.flip + k * 0.12 + 0.34], [0, 1], { ...clamp, easing: OUT });
  const out = (k: number) => interpolate(t, [T.flip + k * 0.12, T.flip + k * 0.12 + 0.1], [0, 1], clamp);
  const stamp = (k: number) => interpolate(t, [T.even + k * 0.14, T.even + k * 0.14 + 0.07, T.even + k * 0.14 + 0.24], [0, 1, 0], clamp);
  const rowIn = (k: number) => interpolate(t, [T.fold + 0.3 + k * 0.1, T.fold + 0.55 + k * 0.1], [0, 1], { ...clamp, easing: OUT });
  const push = interpolate(t, [T.fold, T.party], [1, 1.09], clamp);
  const evenMark = interpolate(t, [T.even - 0.05, T.even + 0.2], [0, 1], clamp);
  const items: { i: 1 | 2 | 3; x: number; y: number; r: number; at: number }[] = [
    // 12-10: 훅 글이 두 줄(「AI에 올렸더니」)이 되어 세 장을 70px 내렸다
    { i: 1, x: 84, y: 570, r: -6, at: 0 },
    { i: 3, x: 440, y: 590, r: 5, at: 0.2 },
    { i: 2, x: 262, y: 520, r: -1.5, at: 0.1 },
  ];
  const mini = (i: number) => ({ x: MINI.x + (i - 1) * MINI.gap, y: MINI.y + (i === 2 ? -4 : 0), r: (i - 2) * 6 });
  return (
    <AbsoluteFill>
      <Bg src="i_receipts2" dim={0.42} />
      {/* 표 카드 */}
      <div style={{ position: 'absolute', left: CARD.left, top: CARD.top, width: CARD.width, borderRadius: 28, background: '#141414', border: '2px solid #2a2a2a', boxShadow: '0 30px 80px rgba(0,0,0,0.55)', padding: '34px 44px 30px', boxSizing: 'border-box', opacity: grow, transform: `scale(${(0.62 + 0.38 * grow) * push})`, transformOrigin: '50% 0%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 70, fontFamily: KO, fontSize: 34, fontWeight: 700, color: GREY, letterSpacing: '-0.02em', paddingBottom: 18, borderBottom: '2px solid #2e2e2e' }}>
          <span style={{ paddingLeft: 132, opacity: interpolate(t, [T.fold + 0.55, T.fold + 0.8], [0, 1], clamp) }}>영수증 3장</span>
          <span style={{ position: 'relative', width: 300, height: 40, textAlign: 'right' }}>
            <span style={{ position: 'absolute', right: 0, opacity: (0.6 + 0.4 * evenMark) * (1 - out(0)) }}>똑같이 나누면</span>
            <span style={{ position: 'absolute', right: 0, color: BUTTER, opacity: flip(0) }}>조건대로 나누면</span>
          </span>
        </div>
        {SPLIT.map((r, k) => {
          const f = flip(k);
          const mine = k === 0;
          const ri = rowIn(k);
          return (
            <div key={r.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 168, borderBottom: k < 2 ? '2px solid #262626' : 'none', opacity: ri, transform: `translateY(${(1 - ri) * 30}px)` }}>
              <div>
                <div style={{ fontFamily: KO, fontSize: 68, fontWeight: 800, color: '#fff', letterSpacing: '-0.04em', lineHeight: 1.1 }}>{r.name}</div>
                <div style={{ fontFamily: KO, fontSize: 34, fontWeight: 600, color: GREY, letterSpacing: '-0.02em', marginTop: 6 }}>{r.note}</div>
              </div>
              <div style={{ position: 'relative', width: 380, height: 100, textAlign: 'right' }}>
                <span style={{ position: 'absolute', right: 0, top: 0, fontFamily: KO, fontSize: 80, fontWeight: 800, letterSpacing: '-0.03em', color: '#fff', opacity: 1 - out(k), transform: `translateY(${-out(k) * 30}px) scale(${1 + stamp(k) * 0.08})`, transformOrigin: '100% 50%' }}>{won(r.even)}</span>
                <span style={{ position: 'absolute', right: 0, top: 0, fontFamily: KO, fontSize: 80, fontWeight: 800, letterSpacing: '-0.03em', color: mine ? BUTTER : '#fff', opacity: f, transform: `translateY(${(1 - f) * 40}px) scale(${mine ? 1 + interpolate(t, [T.done, T.done + 0.1, T.done + 0.3], [0, 0.08, 0], clamp) : 1})`, transformOrigin: '100% 50%' }}>{won(r.fair)}</span>
              </div>
            </div>
          );
        })}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: KO, fontSize: 36, fontWeight: 700, color: GREY, paddingTop: 16, borderTop: '2px solid #2e2e2e', opacity: rowIn(2) }}>
          <span>합계</span>
          <span>{won(TOTAL_WON)}원</span>
        </div>
      </div>
      {/* 영수증 세 장 — 날아들어 흔들리다, 표 머리 줄의 작은 첨부로 줄어든다 */}
      {items.map(({ i, x, y, r, at }) => {
        const p = interpolate(t, [at - 0.25, at + 0.35], [0.4, 1], { ...clamp, easing: OUT });
        const sway = Math.sin((t + at) * 5.2) * 1.6 * (1 - fold);
        const drift = interpolate(t, [0, T.fold], [1.06, 1], clamp);
        const m = mini(i);
        const s = drift * (1 - fold) + MINI.s * fold;
        return (
          <Receipt
            key={i}
            i={i}
            w={RECEIPT_W}
            style={{ left: x + (m.x - x) * fold, top: y + (m.y - y) * fold, transform: `translateY(${(1 - p) * 240}px) rotate(${r * (1 - fold) + m.r * fold + sway}deg) scale(${s * push})`, transformOrigin: '0% 0%' }}
          />
        );
      })}
      {/* 12-10 고침(최종 확인 P1): 영수증을 AI에 올렸다는 단서를 0초부터 — 두 줄 */}
      <Head t={t} at={-0.3} to={T.table + 0.05} text="영수증 세 장," top={250} />
      <Head t={t} at={-0.3} to={T.table + 0.05} text="AI에 올렸더니" top={366} />
      <Head t={t} at={T.table + 0.05} to={T.flip - 0.05} text="사이다만 마신 몽글" />
      {t >= T.flip && <NumArrow size={96} style={{ position: 'absolute', left: 92, top: 286, opacity: interpolate(t, [T.flip, T.flip + 0.3], [0, 1], clamp) }} />}
      <LowShade />
    </AbsoluteFill>
  );
};

/** ③ 5.2~8.75 — 송년회 펠트 판 */
const Party: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill>
      <Felt id="s1" src="i_party3" from={T.party} to={T.pile} hits={[T.zero, T.drop]} origin="32% 62%" push={[1.02, 1.12]} skip={0.3} />
      <Head t={t} at={T.same} to={T.zero - 0.05} text="똑같이 나누자는데" />
      <Head t={t} at={T.zero} text="몽글은 술 한 방울도 안 마심" butter size={76} />
      <LowShade o={0.85} />
    </AbsoluteFill>
  );
};

/** ④ 8.75~11.9 — 영수증 더미에 묻힌 몽글 */
const Pile: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill>
      <Felt id="s2" src="i_receipts2" from={T.pile} to={T.ask} hits={[T.lines13, T.hand]} origin="50% 40%" push={[1.03, 1.12]} />
      <Head t={t} at={T.pile + 0.02} to={T.hand - 0.05} text="영수증 세 장, 품목 13줄" size={96} />
      <Head t={t} at={T.hand} text="손으로는 엄두가 안 남" butter size={96} />
      <LowShade o={0.85} from={1100} />
    </AbsoluteFill>
  );
};

/** ⑤ 11.9~16.25 — 사진 세 장에 붙인 한 줄 */
const ASK_LINES = ['안주는 있던 사람끼리,', '술은 마신 사람끼리 나눠서', '각자 얼마인지 표로 줘'];
const Ask: React.FC = () => {
  const t = useT();
  const a = interpolate(t, [T.ask + 0.15, T.ask + 0.5], [0, 1], { ...clamp, easing: OUT });
  const sub = interpolate(t, [T.booze + 0.4, T.booze + 0.7], [0, 1], { ...clamp, easing: OUT });
  const hot = t >= T.booze ? 1 : t >= T.food ? 0 : -1;
  const drift = interpolate(t, [T.ask, T.check], [1, 1.09], clamp);
  return (
    <AbsoluteFill>
      <Bg src="i_receipts2" dim={0.46} />
      <AbsoluteFill style={{ opacity: interpolate(t, [T.booze - 0.08, T.booze + 0.08], [0, 1], clamp) }}>
        <Img src={staticFile('still/i_party3.jpg')} style={{ width: 1080, height: 1920, objectFit: 'cover', filter: 'blur(14px) brightness(0.5)', transform: `scale(${interpolate(t, [T.booze, T.check], [1.3, 1.4], clamp)})`, transformOrigin: '30% 62%' }} />
        <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.78) 0%, rgba(10,10,10,0.35) 26%, rgba(10,10,10,0) 40%)' }} />
      </AbsoluteFill>
      <p style={{ position: 'absolute', left: 92, top: 500, margin: 0, fontFamily: KO, fontSize: 46, fontWeight: 700, color: '#d8d8d8', letterSpacing: '-0.02em', opacity: a }}>영수증 사진 3장 +</p>
      <div style={{ position: 'absolute', left: 92, top: 580, width: 828, opacity: a, transform: `translateY(${(1 - a) * 30 - (drift - 1) * 120}px) scale(${drift})`, transformOrigin: '0% 0%' }}>
        {ASK_LINES.map((l, k) => {
          const on = k === hot;
          const pulse = on ? interpolate(t, [k === 0 ? T.food : T.booze, (k === 0 ? T.food : T.booze) + 0.1, (k === 0 ? T.food : T.booze) + 0.32], [0, 1, 0], clamp) : 0;
          return (
            <p key={k} style={{ margin: 0, fontFamily: KO, fontSize: 66, fontWeight: 800, lineHeight: 1.26, letterSpacing: '-0.04em', color: on ? BUTTER : '#fff', transform: `scale(${1 + pulse * 0.05})`, transformOrigin: '0% 50%', textShadow: '0 4px 20px rgba(0,0,0,0.5)' }}>
              {k === 0 ? '「' : ''}
              {l}
              {k === ASK_LINES.length - 1 ? '」' : ''}
            </p>
          );
        })}
        <p style={{ margin: '26px 0 0', fontFamily: KO, fontSize: 44, fontWeight: 700, color: '#d8d8d8', letterSpacing: '-0.02em', opacity: sub, textShadow: '0 4px 20px rgba(0,0,0,0.5)' }}>+ 몽글은 술 안 마심, 마린은 2차부터</p>
      </div>
      <Head t={t} at={T.ask + 0.02} text="사진에 한 줄" />
      <LowShade />
    </AbsoluteFill>
  );
};

/** ⑥ 16.25~19.5 — 새 대화 셋, 합계 대조 */
const Verify: React.FC = () => {
  const t = useT();
  const at = [T.three, T.three + 0.3, T.three + 0.6];
  const ok = interpolate(t, [T.match, T.match + 0.25], [0, 1], { ...clamp, easing: OUT });
  const okK = (k: number) => interpolate(t, [T.match + k * 0.14, T.match + k * 0.14 + 0.22], [0, 1], { ...clamp, easing: OUT });
  const zoom = interpolate(t, [T.check, T.leave], [1, 1.05], clamp); // 12-10: 1.1이면 19초 왼쪽 글이 안전선(65px) 밖
  return (
    <AbsoluteFill>
      <Bg src="i_receipts2" dim={0.3} />
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: '50% 30%' }}>
      {at.map((s, k) => {
        const p = interpolate(t, [s, s + 0.3], [0, 1], { ...clamp, easing: OUT });
        return (
          <div key={k} style={{ position: 'absolute', left: 92, top: 480 + k * 220, width: 828, height: 190, borderRadius: 26, background: '#141414', border: `2px solid ${ok > 0.5 ? '#4a4128' : '#2a2a2a'}`, boxSizing: 'border-box', padding: '0 44px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: p, transform: `translateX(${(1 - p) * 80}px)` }}>
            <span style={{ fontFamily: KO, fontSize: 48, fontWeight: 800, color: '#fff', letterSpacing: '-0.03em' }}>새 대화 {k + 1}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <span style={{ fontFamily: KO, fontSize: 36, fontWeight: 700, color: GREY }}>합계</span>
              <span style={{ fontFamily: KO, fontSize: 54, fontWeight: 800, color: '#fff', letterSpacing: '-0.03em' }}>{won(TOTAL_WON)}</span>
              <Check size={56} p={okK(k)} />
            </span>
          </div>
        );
      })}
      <p style={{ position: 'absolute', left: 92, top: 1166, margin: 0, fontFamily: KO, fontSize: 40, fontWeight: 700, color: GREY, opacity: interpolate(t, [T.all, T.all + 0.3], [0, 1], clamp) }}>영수증 세 장 합계도 {won(TOTAL_WON)}원</p>
      </AbsoluteFill>
      <Head t={t} at={T.check + 0.02} to={T.all - 0.05} text="새 대화로 세 번" />
      <Head t={t} at={T.all} text="세 번 다 합계 일치" butter />
      <LowShade />
    </AbsoluteFill>
  );
};

/** ⑦ 19.5~22.35 — 까몽이 문 밖으로 */
const Leave: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill>
      <Felt id="s3" src="i_leave" from={T.leave} to={T.cta} hits={[T.out]} origin="55% 70%" push={[1.03, 1.13]} />
      <Head t={t} at={T.ninety} to={T.out - 0.05} text="90,500원 나온 까몽" />
      <Head t={t} at={T.out} text="까몽님이 나갔습니다" butter />
      <LowShade o={0.85} />
    </AbsoluteFill>
  );
};

/** ⑧ 자료 안내 22.35~ */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT();
  const post = ending === 'post';
  const a = interpolate(t, [T.cta, T.cta + 0.3], [0, 1], { ...clamp, easing: OUT });
  const q = interpolate(t, [T.save - 0.1, T.save + 0.3], [0, 1], { ...clamp, easing: OUT });
  const hits = post ? [TG.pdf, TG.word] : [T.word, T.pdf];
  const kick = hits.reduce((acc, h) => acc + interpolate(t, [h, h + 0.08, h + 0.3], [0, 1, 0], clamp), 0);
  const drift = interpolate(t, [T.cta, END], [1, 1.1], clamp);
  return (
    <AbsoluteFill>
      <AbsoluteFill>
        <Img src={staticFile('still/i_party3.jpg')} style={{ width: 1080, height: 1920, objectFit: 'cover', filter: 'blur(9px) brightness(0.42)', transform: `scale(${1.18 * drift})`, transformOrigin: '30% 62%' }} />
        <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.82) 0%, rgba(10,10,10,0.55) 30%, rgba(10,10,10,0.2) 52%, rgba(10,10,10,0.55) 70%)' }} />
      </AbsoluteFill>
      <NumArrow size={92} style={{ position: 'absolute', left: 92, top: 300, opacity: a, transform: `translateY(${(1 - a) * 30}px) scale(${drift + kick * 0.03})`, transformOrigin: '0% 50%' }} />
      <p style={{ position: 'absolute', left: 92, top: 480, width: 828, margin: 0, fontFamily: KO, fontSize: 66, fontWeight: 800, lineHeight: 1.26, letterSpacing: '-0.04em', color: '#fff', opacity: q, transform: `translateY(${(1 - q) * 24 - (drift - 1) * 160}px)`, textShadow: '0 4px 24px rgba(0,0,0,0.55)' }}>
        「안주는 있던 사람끼리,
        <br />
        술은 마신 사람끼리 나눠서
        <br />
        각자 얼마인지 표로 줘」
      </p>
      <Head t={t} at={T.cta + 0.1} text="한 줄 + 조건 예시 PDF" top={1196} size={84} />
      <Head t={t} at={post ? TG.word - 0.1 : T.word - 0.1} text={post ? '게시글 주소에서' : '댓글에 「정산」'} butter top={1312} size={96} />
    </AbsoluteFill>
  );
};

// ───────────── 본편 ─────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = ending === 'post' ? LEN_POST : LEN;
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name} layout="none">
      <Abs at={a}>{el}</Abs>
    </Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [0, 0.4], [0.5, 1], clamp);
    const tail = interpolate(s, [END - 0.3, END + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.party, '훅 · 영수증 세 장 → 표 · 54,000 → 28,500', <HookTable />)}
      {seq(T.party, T.pile, '송년회 · 사이다 한 잔', <Party />)}
      {seq(T.pile, T.ask, '영수증 더미 · 품목 13줄', <Pile />)}
      {seq(T.ask, T.check, '붙인 한 줄', <Ask />)}
      {seq(T.check, T.leave, '새 대화 셋 · 합계 일치', <Verify />)}
      {seq(T.leave, T.cta, '까몽 나감', <Leave />)}
      <Sequence from={F(END)} durationInFrames={F(len) - F(END)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(END) - F(T.cta) + 6} name="자료 안내" layout="none">
        <Abs at={T.cta}>
          <Cta ending={ending} />
        </Abs>
      </Sequence>
      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => bgmVol(f)} />}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {sfx.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={F(s.at)} name={`효과음 ${s.file}`}>
          <Audio src={staticFile(`sfx/${s.file}.wav`)} volume={MASTER * s.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

const Abs: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => (
  <TimeCtx.Provider value={at}>
    <AbsoluteFill>{children}</AbsoluteFill>
  </TimeCtx.Provider>
);

/** 핵심 장면(장면 심사) — 시청자가 보는 그대로 0~5.2초 */
export const Scene: React.FC = () => <Film />;
