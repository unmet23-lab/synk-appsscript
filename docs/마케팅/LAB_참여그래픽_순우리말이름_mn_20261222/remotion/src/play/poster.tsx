// 2분할 무대와 첫 장면 포스터 — 영상 첫 장면 앞부분(Film.tsx Hook, HOOK_CUT 전)과 표지(Cover.tsx)가 같은 그림을 쓴다.
// HOOK_CUT부터 훅 끝까지는 두 번째 컷(HookCut — 풀블리드 딥 컬러 + 가운데 밝은 대형 카드)으로 바뀐다.
// 위 48%(편 색)에 흰 몽골어 제목과 보조 줄, 아래 52%(밝은 편 색)에 한국어 8단어 미니 칩과 대표 조합 카드, 경계에 4px 강조 줄.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { CHIPS, HOOK_CARD, SUB, TITLE } from './copy';
import { COL, CREAM, HOOK_LINE, HOOK_SPLIT, HOOK_TOP, PAPER, PAPER_DIM, PAPER_HAIR, PAPER_INK, SAFE, WHITE } from './timeline';
import { MeaningIcon } from './icon';
import { fit, fitChip, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const lit = (t: number, [a, b]: readonly [number, number]) => ramp(t, a, 0.2) * (1 - ramp(t, b, 0.2));
const BACK = Easing.out(Easing.back(1.7));
const bump = (t: number, t0: number, d = 0.5) => Math.sin(Math.PI * interpolate(t, [t0, t0 + d], [0, 1], clamp));
/** 칩이 켜지는 정도 — 1행 → 2행 차례로 하나씩, 줄 끝 칩은 end까지 켜져 있다. 포스터와 두 번째 컷이 같은 때를 쓴다. */
const chipOn = (t: number, row: number, k: number, end: number) => {
  const a = 0.2 + k * 0.45 + row * 0.2;
  return lit(t, [a, k === 3 ? end : a + 0.45]);
};

/** 위아래 두 색 덩이 + 경계 줄(선택) */
export const SplitBg: React.FC<{ at: number; top: string; bottom: string; line?: { color: string; h: number } }> = ({ at, top, bottom, line }) => (
  <AbsoluteFill>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: at, background: top }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: at, bottom: 0, background: bottom }} />
    {line ? <div style={{ position: 'absolute', left: 0, right: 0, top: at - line.h / 2, height: line.h, background: line.color }} /> : null}
  </AbsoluteFill>
);

export const HookBg: React.FC = () => <SplitBg at={HOOK_SPLIT} top={HOOK_TOP} bottom={PAPER} line={{ color: HOOK_LINE, h: 4 }} />;

const CHIP = { w: (COL - 3 * 16) / 4, h: 92, gap: 16 };
// 줄마다 같은 크기 — 한 줄로 36px 이상 들어가면 한 줄, 아니면 낱말에서 두 줄
const CHIP_TYPE = CHIPS.map((row) => fitChip(row, CHIP.w - 20, 44, 36, 36));
const TITLE_SIZE = fit(TITLE.split(' '), COL, 84);
const CARD_KO = fit([HOOK_CARD.ko], COL - 48, 84);

/** 첫 장면 글 — 글은 0.0초 첫 프레임부터 다 놓여 있다. t를 주면 칩이 차례로 켜지고, 없으면(표지) 멈춰 있다. end는 칩이 꺼지는 때(초). */
export const HookPoster: React.FC<{ t?: number; end?: number }> = ({ t, end = 4.2 }) => {
  const rows = [HOOK_SPLIT + 52, HOOK_SPLIT + 52 + CHIP.h + CHIP.gap];
  const cardTop = HOOK_SPLIT + 288;
  return (
    <>
      {/* 제목 덩이는 아래(경계 64px 위)에 붙여 쌓는다 — 줄 수가 늘어도 경계를 넘지 않는다 */}
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, bottom: 1920 - (HOOK_SPLIT - 64), display: 'flex', flexDirection: 'column', gap: 26 }}>
        <div style={{ ...type('latin', 800, TITLE_SIZE, 1.06), letterSpacing: '-0.025em', textWrap: 'balance', color: WHITE }}>{TITLE}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ width: 36, height: 4, background: HOOK_LINE, flex: 'none' }} />
          <div style={{ ...type('latin', 500, 42, 1.15), color: CREAM }}>{SUB}</div>
        </div>
      </div>
      {CHIPS.map((items, row) =>
        items.map((ko, k) => {
          const on = t === undefined ? 0 : chipOn(t, row, k, end);
          const ct = CHIP_TYPE[row];
          return (
            <div key={ko} style={{ position: 'absolute', left: SAFE.left + k * (CHIP.w + CHIP.gap), top: rows[row], width: CHIP.w, height: CHIP.h }}>
              <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${PAPER_HAIR}` }} />
              <div style={{ position: 'absolute', inset: 0, background: HOOK_LINE, opacity: 0.14 * on }} />
              <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HOOK_LINE}`, opacity: 0.9 * on }} />
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, background: HOOK_LINE, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
              <div style={{ position: 'absolute', inset: '0 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', ...type('ko', 800, ct.size, 1.08), letterSpacing: '-0.02em', color: PAPER_INK, whiteSpace: ct.wrap ? 'normal' : 'nowrap' }}>{ko}</div>
            </div>
          );
        }),
      )}
      <div style={{ position: 'absolute', left: SAFE.left, top: cardTop, width: COL, height: 150, display: 'flex', alignItems: 'center', gap: 28, color: PAPER_INK }}>
        <div style={{ width: 12, height: 150, background: HOOK_LINE, flex: 'none' }} />
        <div>
          <div style={{ ...type('latin', 600, 36, 1.1), whiteSpace: 'nowrap' }}>{HOOK_CARD.eq}</div>
          <div style={{ ...type('ko', 800, CARD_KO, 1.15), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{HOOK_CARD.ko}</div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 20 }}>
          <div style={{ ...type('latin', 700, 46, 1), whiteSpace: 'nowrap' }}>{HOOK_CARD.mean}</div>
          <MeaningIcon kind="star" size={130} t={t ?? 0} />
        </div>
      </div>
    </>
  );
};

// 훅 두 번째 컷 — 화면 전체가 딥 컬러 무대로 바뀌고, 위에 큰 + 조합 배지와 보조 줄, 가운데 밝은 대형 카드(대표 조합 + 한국어 8단어 칩)가 뜬다.
// 글은 모두 x 72~908 · y 400~1200 안(드리프트 ±41px를 넣어도 280~1410 안).
const CUT_CARD = { top: 600, h: 600, pad: 56, padR: 40 };
const CUT_IN = CUT_CARD.pad + 12;
const CUT_W = COL - CUT_IN - CUT_CARD.padR;
const CUT_CHIP = { w: (CUT_W - 3 * 14) / 4, h: 120, gap: 14 };
const CUT_CHIP_TYPE = CHIPS.map((row) => fitChip(row, CUT_CHIP.w - 12, 48, 36, 40));
const CUT_KO = fit([HOOK_CARD.ko], CUT_W, 116);
const CUT_SUB = Math.max(40, fit([SUB], COL - 150, 52));

/** 훅 두 번째 컷의 바탕 — 풀블리드 딥 컬러 */
export const HookCutBg: React.FC = () => <AbsoluteFill style={{ background: HOOK_TOP }} />;

/** 훅 두 번째 컷 글 — from은 컷이 시작하는 때(초), end는 칩이 꺼지는 때(초) */
export const HookCut: React.FC<{ t: number; from: number; end: number }> = ({ t, from, end }) => {
  const pop = interpolate(t, [from, from + 0.3], [0, 1], { ...clamp, easing: BACK });
  const card = ramp(t, from, 0.28);
  const b = bump(t, from + 0.45, 0.6);
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 410, display: 'flex', alignItems: 'center', gap: 30 }}>
        <div style={{ width: 120, height: 120, flex: 'none', background: HOOK_LINE, color: HOOK_TOP, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 800, 104, 1), transform: `scale(${0.6 + 0.4 * pop})` }}>+</div>
        <div style={{ ...type('latin', 600, CUT_SUB, 1.12), color: CREAM, opacity: card, transform: `translateX(${(1 - card) * 30}px)` }}>{SUB}</div>
      </div>
      <div style={{ position: 'absolute', left: SAFE.left, top: CUT_CARD.top, width: COL, height: CUT_CARD.h, background: PAPER, color: PAPER_INK, opacity: card, transform: `scale(${0.92 + 0.08 * card})`, transformOrigin: 'center top' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 12, background: HOOK_LINE }} />
        <div style={{ position: 'absolute', left: CUT_IN, right: CUT_CARD.padR, top: 44, ...type('latin', 600, 40, 1.1), color: PAPER_DIM, whiteSpace: 'nowrap' }}>{HOOK_CARD.eq}</div>
        <div style={{ position: 'absolute', left: CUT_IN, top: 104, ...type('ko', 800, CUT_KO, 1.12), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.04 * b})` }}>{HOOK_CARD.ko}</div>
        <div style={{ position: 'absolute', right: CUT_CARD.padR, top: 48, transform: `scale(${0.7 + 0.3 * pop})` }}><MeaningIcon kind="star" size={190} t={t} /></div>
        <div style={{ position: 'absolute', left: CUT_IN, right: CUT_CARD.padR, top: 270, height: 1, background: PAPER_HAIR }} />
        {CHIPS.map((items, row) =>
          items.map((ko, k) => {
            const on = chipOn(t, row, k, end);
            const ct = CUT_CHIP_TYPE[row];
            const p = ramp(t, from + 0.1 + row * 0.08 + k * 0.04, 0.3);
            return (
              <div key={ko} style={{ position: 'absolute', left: CUT_IN + k * (CUT_CHIP.w + CUT_CHIP.gap), top: 310 + row * (CUT_CHIP.h + CUT_CHIP.gap), width: CUT_CHIP.w, height: CUT_CHIP.h, opacity: p, transform: `translateY(${(1 - p) * 20}px) scale(${1 + 0.04 * on})` }}>
                <div style={{ position: 'absolute', inset: 0, background: WHITE, boxSizing: 'border-box', border: `1px solid ${PAPER_HAIR}` }} />
                <div style={{ position: 'absolute', inset: 0, background: HOOK_LINE, opacity: 0.22 * on }} />
                <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `2px solid ${HOOK_LINE}`, opacity: on }} />
                <div style={{ position: 'absolute', inset: '0 6px', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', ...type('ko', 800, ct.size, 1.08), letterSpacing: '-0.02em', whiteSpace: ct.wrap ? 'normal' : 'nowrap' }}>{ko}</div>
              </div>
            );
          }),
        )}
      </div>
    </>
  );
};
