// 첫 장면 — 태어난 달(성)과 태어난 날(이름) 돌림판 둘이 0초부터 돌다가, 성이 먼저 멎고 이름이 뒤따라 멎어 대표 조합 「김한별」이 된다.
// 표지(Cover.tsx)는 두 돌림판이 멎은 순간을 그대로 쓴다. 글은 x 72~908 · y 280~1410 안에 두고, 그 아래는 돌림판의 다음 줄들이 화면 끝까지 이어진다.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { REEL } from './config';
import { ROWS1, ROWS2, SUB, TITLE } from './copy';
import type { Pick } from './copy';
import { MeaningIcon } from './icon';
import { COL, CREAM, HOOK_LINE, HOOK_TOP, PAPER, PAPER_DIM, PAPER_INK, SAFE, WHITE } from './timeline';
import { fit, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const BACK = Easing.out(Easing.back(2.2));
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });

export const REEL_TOP = 800; // 돌림판이 시작하는 높이
const MID = 1078; // 멎는 줄의 가운데
const PITCH = 336; // 줄 사이
const GLYPH = 220;
const SPLIT_X = 336; // 두 돌림판 사이
type Wheel = { x: number; rows: readonly Pick[]; hit: number; turns: number; stop: number };
const WHEELS: readonly [Wheel, Wheel] = [
  { x: SAFE.left, rows: ROWS1, hit: 0, turns: 4, stop: REEL.surname },
  { x: SPLIT_X + 30, rows: ROWS2, hit: 2, turns: 7, stop: REEL.given },
];
const HIT = ROWS2[WHEELS[1].hit];
const mod = (i: number, n: number) => ((i % n) + n) % n;

/** t초에 멎는 줄 자리에 있는 줄 번호(소수) — 빠르게 돌다 천천히 멎는다 */
const spin = (w: Wheel, t: number) => w.hit - w.turns * (1 - Math.min(1, t / w.stop)) ** 2.6;
/** 멎을 때 한 번 튕긴다 */
const settle = (w: Wheel, t: number) => (t < w.stop ? 0 : 15 * Math.exp(-9 * (t - w.stop)) * Math.sin((t - w.stop) * 21));

const Column: React.FC<{ w: Wheel; t: number; id: string }> = ({ w, t, id }) => {
  const p = spin(w, t);
  const speed = Math.abs(spin(w, t + 1 / 60) - spin(w, t - 1 / 60)) * PITCH; // 한 프레임에 지나는 px
  const blur = Math.min(26, speed * 0.17);
  const done = ramp(t, w.stop - 0.08, 0.3);
  const base = Math.round(p);
  return (
    <>
      <svg width={0} height={0} style={{ position: 'absolute' }}>
        <filter id={id} x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation={`0 ${blur.toFixed(2)}`} /></filter>
      </svg>
      {[-2, -1, 0, 1, 2, 3].map((k) => {
        const i = base + k;
        const row = w.rows[mod(i, w.rows.length)];
        const y = MID - REEL_TOP + (i - p) * PITCH + settle(w, t);
        const won = i === w.hit && t >= w.stop - 0.08;
        const alpha = won ? 1 : 0.9 - 0.68 * done;
        return (
          <div key={i} style={{ position: 'absolute', left: w.x, top: y - PITCH / 2, height: PITCH, opacity: alpha, filter: blur > 0.6 ? `url(#${id})` : undefined, whiteSpace: 'nowrap' }}>
            <div style={{ ...type('latin', 700, 40, 1), paddingTop: 34, color: won ? PAPER_INK : PAPER_DIM }}>{row.mn}</div>
            <div style={{ ...type('ko', 800, GLYPH, 1), marginTop: 10, letterSpacing: '-0.04em', color: PAPER_INK }}>{row.ko}</div>
          </div>
        );
      })}
    </>
  );
};

const TITLE_SIZE = fit(TITLE.split(' '), COL, 84);

/** 첫 장면 글과 돌림판. drift는 제목이 천천히 흐르는 px */
export const ReelHook: React.FC<{ t: number; drift?: number }> = ({ t, drift = 0 }) => {
  const [a, b] = WHEELS;
  const left = ramp(t, a.stop - 0.05, 0.22);
  const right = ramp(t, b.stop - 0.05, 0.22);
  const pop = interpolate(t, [b.stop, b.stop + 0.34], [0, 1], { ...clamp, easing: BACK });
  // 멎은 뒤에도 화면이 서지 않게 멎는 줄 쪽으로 천천히 다가간다
  const push = 1 + 0.05 * interpolate(t, [b.stop, b.stop + 1.9], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const bandTop = MID - REEL_TOP - PITCH / 2;
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, bottom: 1920 - (REEL_TOP - 58), display: 'flex', flexDirection: 'column', gap: 26, transform: `translateY(${drift}px) rotate(0.01deg)` }}>
        <div style={{ ...type('latin', 800, TITLE_SIZE, 1.06), letterSpacing: '-0.025em', textWrap: 'balance', color: WHITE }}>{TITLE}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ width: 36, height: 4, background: HOOK_LINE, flex: 'none' }} />
          <div style={{ ...type('latin', 600, 44, 1.15), color: CREAM }}>{SUB}</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: REEL_TOP, bottom: 0, overflow: 'hidden', background: PAPER }}>
        <div style={{ position: 'absolute', inset: 0, transformOrigin: `${SAFE.left}px ${MID - REEL_TOP}px`, transform: `scale(${push})` }}>
          {/* 멎는 줄 — 두 돌림판이 멎을 때마다 별빛 노랑으로 찬다 */}
          <div style={{ position: 'absolute', left: -60, width: SPLIT_X + 60, top: bandTop, height: PITCH, background: HOOK_LINE, transformOrigin: 'left center', transform: `scaleX(${left})` }} />
          <div style={{ position: 'absolute', left: SPLIT_X - 1, right: -60, top: bandTop, height: PITCH, background: HOOK_LINE, transformOrigin: 'left center', transform: `scaleX(${right})` }} />
          <Column w={a} t={t} id="reel-a" />
          <Column w={b} t={t} id="reel-b" />
          <div style={{ position: 'absolute', left: -60, right: -60, top: bandTop, height: 3, background: PAPER_INK, opacity: 0.9 }} />
          <div style={{ position: 'absolute', left: -60, right: -60, top: bandTop + PITCH - 3, height: 3, background: PAPER_INK, opacity: 0.9 }} />
          <div style={{ position: 'absolute', left: SPLIT_X, width: 2, top: -200, bottom: -200, background: 'rgba(17,17,17,0.18)' }} />
          {HIT.icon ? (
            <div style={{ position: 'absolute', left: 764, width: 144, top: bandTop + 78, opacity: Math.min(1, pop * 2), transform: `scale(${pop})` }}>
              <svg width={0} height={0} style={{ position: 'absolute' }} />
              <div style={{ width: 144, height: 144, borderRadius: 72, background: HOOK_TOP, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MeaningIcon kind={HIT.icon} size={104} t={t} /></div>
            </div>
          ) : null}
        </div>
        {/* 원통처럼 위아래가 어두워진다 — 아래는 앱 글이 얹히는 자리라 더 짙다 */}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 120, background: 'linear-gradient(180deg, rgba(22,32,74,0.34), rgba(22,32,74,0))' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 560, background: `linear-gradient(0deg, ${HOOK_TOP} 0%, rgba(22,32,74,0.86) 34%, rgba(22,32,74,0) 100%)` }} />
      </div>
    </AbsoluteFill>
  );
};
