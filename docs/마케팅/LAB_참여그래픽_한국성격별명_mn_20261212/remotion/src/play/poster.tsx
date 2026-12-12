// 2분할 무대와 첫 장면 포스터 — 영상 첫 장면(Film.tsx Hook)과 표지(Cover.tsx)가 같은 그림을 쓴다.
// 위 48%는 순흑 #0B0B0D 위에 흰 몽골어 제목, 아래 52%는 종이 #FAF8F4 위에 한국어 8단어 미리보기와 대표 조합 카드, 경계에 4px 레드 줄.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { DRINKS, EX1, SEASONS, TITLE } from './copy';
import { COL, HOOK_SPLIT, PAPER, PAPER_HAIR, PAPER_INK, SAFE, SPLIT_INK, SPLIT_RED, WHITE } from './timeline';
import { Row, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number | undefined, t0: number): React.CSSProperties => {
  if (t === undefined) return {};
  const p = ramp(t, t0, 0.35);
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};
const lit = (t: number, [a, b]: readonly [number, number]) => ramp(t, a, 0.2) * (1 - ramp(t, b, 0.2));

/** 위아래 두 색 덩이 + 경계 줄(선택) */
export const SplitBg: React.FC<{ at: number; top: string; bottom: string; line?: { color: string; h: number } }> = ({ at, top, bottom, line }) => (
  <AbsoluteFill>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: at, background: top }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: at, bottom: 0, background: bottom }} />
    {line ? <div style={{ position: 'absolute', left: 0, right: 0, top: at - line.h / 2, height: line.h, background: line.color }} /> : null}
  </AbsoluteFill>
);

export const HookBg: React.FC = () => <SplitBg at={HOOK_SPLIT} top={SPLIT_INK} bottom={PAPER} line={{ color: SPLIT_RED, h: 4 }} />;

/** 첫 장면 글 — t를 주면 하나씩 떠오르고 칩이 차례로 켜지며, 없으면(표지) 다 놓인 채 멈춰 있다 */
export const HookPoster: React.FC<{ t?: number }> = ({ t }) => {
  const chip = { w: (COL - 3 * 16) / 4, h: 92, gap: 16 };
  const rows = [{ top: HOOK_SPLIT + 52, items: SEASONS }, { top: HOOK_SPLIT + 52 + 92 + 16, items: DRINKS }];
  const cardTop = HOOK_SPLIT + 300;
  return (
    <>
      <Row top={410} style={{ ...type('latin', 800, 100, 1.04), letterSpacing: '-0.025em', color: WHITE, ...rise(t, 0.05) }}>{TITLE}</Row>
      {rows.map((r, row) =>
        r.items.map((x, k) => {
          const a = 0.9 + k * 0.75 + row * 0.35;
          const on = t === undefined ? 0 : lit(t, [a, k === 3 ? 4.2 : a + 0.75]);
          return (
            <div key={x.ko} style={{ position: 'absolute', left: SAFE.left + k * (chip.w + chip.gap), top: r.top, width: chip.w, height: chip.h, ...rise(t, 0.25 + row * 0.12 + k * 0.05) }}>
              <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${PAPER_HAIR}` }} />
              <div style={{ position: 'absolute', inset: 0, background: SPLIT_RED, opacity: 0.12 * on }} />
              <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${SPLIT_RED}`, opacity: 0.8 * on }} />
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, background: SPLIT_RED, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 44), letterSpacing: '-0.02em', color: PAPER_INK, whiteSpace: 'nowrap' }}>{x.ko}</div>
            </div>
          );
        }),
      )}
      <div style={{ position: 'absolute', left: SAFE.left, top: cardTop, width: COL, height: 150, display: 'flex', alignItems: 'center', gap: 28, color: PAPER_INK, ...rise(t, 0.5) }}>
        <div style={{ width: 12, height: 150, background: SPLIT_RED, flex: 'none' }} />
        <div>
          <div style={{ ...type('latin', 600, 36, 1.1), whiteSpace: 'nowrap' }}>{EX1.eq}</div>
          <div style={{ ...type('ko', 800, 84, 1.15), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{EX1.ko}</div>
        </div>
      </div>
    </>
  );
};
