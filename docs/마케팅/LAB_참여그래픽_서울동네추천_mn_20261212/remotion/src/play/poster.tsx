// 2분할 무대와 첫 장면 포스터 — 영상 첫 장면 앞부분(Film.tsx Hook, HOOK_CUT 전)과 표지(Cover.tsx)가 같은 그림을 쓴다(첫 장면 = 표지).
// HOOK_CUT부터 훅 끝까지는 두 번째 컷(HookCut — 풀블리드 코발트 + 가운데 쿨 화이트 대형 카드)으로 바뀐다.
// 위 48% 코발트 #13389E에 크림 SYNK LAB · 흰 큰 제목 · 보조, 경계 4px 코랄 #E63946, 아래 52% 쿨 화이트 #F3F6FB에 8단어 미니 칩과 코랄 바 대표 예시 카드.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { CHIPS, EX1, SUB, TITLE } from './copy';
import { COBALT, COL, COOL_WHITE, CORAL, CREAM, HOOK_SPLIT, NAVY_INK, SAFE, WHITE } from './timeline';
import { Row, type } from './ui';

const BACK = Easing.out(Easing.back(1.7));

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number | undefined, t0: number): React.CSSProperties => {
  if (t === undefined) return {};
  const p = ramp(t, t0, 0.35);
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};
const lit = (t: number, [a, b]: readonly [number, number]) => ramp(t, a, 0.2) * (1 - ramp(t, b, 0.2));
const bump = (t: number, t0: number, d = 0.5) => Math.sin(Math.PI * interpolate(t, [t0, t0 + d], [0, 1], clamp));

/** 위아래 두 색 덩이 + 경계 줄(선택) */
export const SplitBg: React.FC<{ at: number; top: string; bottom: string; line?: { color: string; h: number } }> = ({ at, top, bottom, line }) => (
  <AbsoluteFill>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: at, background: top }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: at, bottom: 0, background: bottom }} />
    {line ? <div style={{ position: 'absolute', left: 0, right: 0, top: at - line.h / 2, height: line.h, background: line.color }} /> : null}
  </AbsoluteFill>
);

export const HookBg: React.FC = () => <SplitBg at={HOOK_SPLIT} top={COBALT} bottom={COOL_WHITE} line={{ color: CORAL, h: 4 }} />;

// 칩이 켜지는 때 — v1 뒷문장 「Төрсөн өдөр, аяллын хэв маягаа…」(2.78초~)에 맞춰 1행(분위기) → 2행(동네) 차례로, 대표 카드는 5.1초에 한 번 부푼다
const chipAt = (row: number, k: number) => 2.9 + row * 1.15 + k * 0.27;
const CARD_BUMP = 5.1;

/** 첫 장면 글 — t를 주면 하나씩 떠오르고 칩이 차례로 켜지며, 없으면(표지) 다 놓인 채 멈춰 있다 */
export const HookPoster: React.FC<{ t?: number }> = ({ t }) => {
  const chip = { w: (COL - 3 * 16) / 4, h: 92, gap: 16 };
  const rowsTop = [HOOK_SPLIT + 52, HOOK_SPLIT + 52 + 92 + 16];
  const cardTop = HOOK_SPLIT + 300;
  const b = t === undefined ? 0 : bump(t, CARD_BUMP, 0.6);
  return (
    <>
      <Row top={400} style={{ ...type('latin', 800, 84, 1.05), letterSpacing: '-0.025em', color: WHITE, ...rise(t, 0.05) }}>{TITLE}</Row>
      <Row top={720} style={{ ...type('latin', 400, 40, 1.2), color: CREAM, ...rise(t, 0.45) }}>{SUB}</Row>
      {CHIPS.map((items, row) =>
        items.map((x, k) => {
          const a = chipAt(row, k);
          const on = t === undefined ? 0 : lit(t, [a, a + 0.5]);
          return (
            <div key={x} style={{ position: 'absolute', left: SAFE.left + k * (chip.w + chip.gap), top: rowsTop[row], width: chip.w, height: chip.h, ...rise(t, 0.6 + row * 0.12 + k * 0.05) }}>
              <div style={{ position: 'absolute', inset: 0, background: WHITE, boxSizing: 'border-box', border: '1px solid rgba(19,56,158,0.22)' }} />
              <div style={{ position: 'absolute', inset: 0, background: CORAL, opacity: 0.12 * on }} />
              <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${CORAL}`, opacity: 0.85 * on }} />
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, background: CORAL, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 40), letterSpacing: '-0.02em', color: NAVY_INK, whiteSpace: 'nowrap' }}>{x}</div>
            </div>
          );
        }),
      )}
      <div style={{ position: 'absolute', left: SAFE.left, top: cardTop, width: COL, height: 150, display: 'flex', alignItems: 'center', gap: 28, color: NAVY_INK, transformOrigin: 'left center', transform: `scale(${1 + 0.03 * b})`, ...rise(t, 1.0) }}>
        <div style={{ width: 12, height: 150, background: CORAL, flex: 'none' }} />
        <div>
          <div style={{ ...type('latin', 600, 36, 1.1), whiteSpace: 'nowrap' }}>{EX1.eq}</div>
          <div style={{ ...type('ko', 800, 84, 1.15), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{EX1.ko}</div>
        </div>
      </div>
    </>
  );
};

// 훅 두 번째 컷 — 화면 전체가 코발트 무대로 바뀌고, 위에 큰 + 조합 배지와 보조 줄, 가운데 쿨 화이트 대형 카드(대표 조합 + 한국어 8단어 칩)가 뜬다.
// 글은 모두 x 72~908 · y 400~1200 안(물결 ±24px를 넣어도 280~1410 안).
const CUT_CARD = { top: 600, h: 600, pad: 56, padR: 40 };
const CUT_IN = CUT_CARD.pad + 12;
const CUT_W = COL - CUT_IN - CUT_CARD.padR;
const CUT_CHIP = { w: (CUT_W - 3 * 14) / 4, h: 120, gap: 14 };

/** 훅 두 번째 컷의 바탕 — 풀블리드 코발트 */
export const HookCutBg: React.FC = () => <AbsoluteFill style={{ background: COBALT }} />;

/** 훅 두 번째 컷 글 — from은 컷이 시작하는 때(초) */
export const HookCut: React.FC<{ t: number; from: number }> = ({ t, from }) => {
  const pop = interpolate(t, [from, from + 0.3], [0, 1], { ...clamp, easing: BACK });
  const card = ramp(t, from, 0.28);
  const b = bump(t, CARD_BUMP, 0.6);
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 410, display: 'flex', alignItems: 'center', gap: 30 }}>
        <div style={{ width: 120, height: 120, flex: 'none', background: CORAL, color: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 800, 104, 1), transform: `scale(${0.6 + 0.4 * pop})` }}>+</div>
        <div style={{ ...type('latin', 600, 40, 1.15), color: CREAM, opacity: card, transform: `translateX(${(1 - card) * 30}px)` }}>{SUB}</div>
      </div>
      <div style={{ position: 'absolute', left: SAFE.left, top: CUT_CARD.top, width: COL, height: CUT_CARD.h, background: COOL_WHITE, color: NAVY_INK, opacity: card, transform: `scale(${0.92 + 0.08 * card})`, transformOrigin: 'center top' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 12, background: CORAL }} />
        <div style={{ position: 'absolute', left: CUT_IN, right: CUT_CARD.padR, top: 44, ...type('latin', 600, 40, 1.1), color: 'rgba(14,26,51,0.62)', whiteSpace: 'nowrap' }}>{EX1.eq}</div>
        <div style={{ position: 'absolute', left: CUT_IN, top: 104, ...type('ko', 800, 112, 1.12), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.04 * b})` }}>{EX1.ko}</div>
        <div style={{ position: 'absolute', left: CUT_IN, right: CUT_CARD.padR, top: 270, height: 1, background: 'rgba(19,56,158,0.22)' }} />
        {CHIPS.map((items, row) =>
          items.map((x, k) => {
            const a = chipAt(row, k);
            const on = lit(t, [a, a + 0.5]);
            const p = ramp(t, from + 0.1 + row * 0.08 + k * 0.04, 0.3);
            return (
              <div key={x} style={{ position: 'absolute', left: CUT_IN + k * (CUT_CHIP.w + CUT_CHIP.gap), top: 310 + row * (CUT_CHIP.h + CUT_CHIP.gap), width: CUT_CHIP.w, height: CUT_CHIP.h, opacity: p, transform: `translateY(${(1 - p) * 20}px) scale(${1 + 0.04 * on})` }}>
                <div style={{ position: 'absolute', inset: 0, background: WHITE, boxSizing: 'border-box', border: '1px solid rgba(19,56,158,0.22)' }} />
                <div style={{ position: 'absolute', inset: 0, background: CORAL, opacity: 0.16 * on }} />
                <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `2px solid ${CORAL}`, opacity: on }} />
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 40), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{x}</div>
              </div>
            );
          }),
        )}
      </div>
    </>
  );
};
