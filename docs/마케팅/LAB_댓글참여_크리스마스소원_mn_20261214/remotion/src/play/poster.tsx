// 2분할 무대와 첫 장면 — 영상 첫 장면 앞부분(HOOK_CUT 전)과 표지(Cover.tsx)가 같은 포스터를 쓴다.
// 포스터 글은 0.0초 첫 프레임부터 다 놓여 있고, 움직임은 칩이 차례로 켜지는 것과 글 층의 흐름이다.
// HOOK_CUT부터 훅 끝까지는 두 번째 컷(HookCut — 풀블리드 딥 포레스트 + 가운데 밝은 대형 카드).
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { CHIPS, HOOK_CARD, SUB, TITLE } from './copy';
import { bump, lit, ramp } from './motion';
import { COL, CREAM, FOREST, HOOK_SPLIT, LIME, PAPER, PAPER_HAIR, SAFE, WHITE } from './timeline';
import { fit, type } from './ui';

/** 위아래 두 색 덩이 + 경계 줄(선택) */
export const SplitBg: React.FC<{ at: number; top: string; bottom: string; line?: { color: string; h: number } }> = ({ at, top, bottom, line }) => (
  <AbsoluteFill>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: at, background: top }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: at, bottom: 0, background: bottom }} />
    {line ? <div style={{ position: 'absolute', left: 0, right: 0, top: at - line.h / 2, height: line.h, background: line.color }} /> : null}
  </AbsoluteFill>
);
// 이 편(12-24)은 지난 편(12-23 카페주문)의 위 어둠 · 아래 밝음 2분할과 첫 장면이 같은 틀로 잡혀(무대반복 0.042), 첫 장면을 풀블리드 딥 버건디 + 골드 경계 줄로 바꾼다.
export const HookBg: React.FC = () => <SplitBg at={HOOK_SPLIT} top={FOREST} bottom={FOREST} line={{ color: LIME, h: 4 }} />;
export const HookCutBg: React.FC = () => <AbsoluteFill style={{ background: FOREST }} />;

const CHIP_LIST = CHIPS.flat();
/** 응원 칩 2 × 2 — on(k)은 k번째 칩이 라임 골드로 켜진 정도 */
const ChipGrid: React.FC<{ left: number; top: number; width: number; h: number; size: number; on: (k: number) => number }> = ({ left, top, width, h, size, on }) => {
  const w = (width - 16) / 2;
  return (
    <>
      {CHIP_LIST.map((ko, k) => {
        const v = on(k);
        return (
          <div key={ko} style={{ position: 'absolute', left: left + (k % 2) * (w + 16), top: top + Math.floor(k / 2) * (h + 16), width: w, height: h, boxSizing: 'border-box', background: WHITE, border: `1px solid ${PAPER_HAIR}`, transform: `scale(${1 + 0.025 * v})` }}>
            <div style={{ position: 'absolute', inset: -1, background: LIME, opacity: v }} />
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, size), letterSpacing: '-0.02em', color: FOREST, whiteSpace: 'nowrap' }}>{ko}</div>
          </div>
        );
      })}
    </>
  );
};
/** 칩 넷을 from부터 step초 간격으로 하나씩 켠다(마지막 칩은 계속 켜져 있다) */
const chipOn = (t: number, from: number, step: number) => (k: number) => lit(t, [from + k * step, k === 3 ? from + 99 : from + (k + 1) * step]);

const TITLE_SIZE = fit(TITLE.split(' '), COL, 84);
const SUB_SIZE = fit([SUB], COL - 54, 44);
const CARD_KO = fit([HOOK_CARD.ko], COL - 48, 84);

/** 첫 장면 글 — t가 없으면(표지) 칩이 꺼진 채 멈춰 있다 */
export const HookPoster: React.FC<{ t?: number }> = ({ t }) => (
  <>
    {/* 제목 덩이는 아래(경계 64px 위)에 붙여 쌓는다 — 줄 수가 늘어도 경계를 넘지 않는다 */}
    <div style={{ position: 'absolute', left: SAFE.left, width: COL, bottom: 1920 - (HOOK_SPLIT - 64), display: 'flex', flexDirection: 'column', gap: 26 }}>
      <div style={{ ...type('latin', 800, TITLE_SIZE, 1.06), letterSpacing: '-0.025em', textWrap: 'balance', color: WHITE }}>{TITLE}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <div style={{ width: 36, height: 4, background: LIME, flex: 'none' }} />
        <div style={{ ...type('latin', 500, SUB_SIZE, 1.15), color: CREAM }}>{SUB}</div>
      </div>
    </div>
    <ChipGrid left={SAFE.left} top={HOOK_SPLIT + 52} width={COL} h={100} size={52} on={t === undefined ? () => 0 : chipOn(t, 0.35, 0.5)} />
    <div style={{ position: 'absolute', left: SAFE.left, top: HOOK_SPLIT + 292, width: COL, height: 140, display: 'flex', alignItems: 'center', gap: 28, color: WHITE }}>
      <div style={{ width: 12, height: 140, background: LIME, flex: 'none' }} />
      <div>
        <div style={{ ...type('latin', 600, 36, 1.1), whiteSpace: 'nowrap' }}>{HOOK_CARD.eq}</div>
        <div style={{ ...type('ko', 800, CARD_KO, 1.12), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{HOOK_CARD.ko}</div>
      </div>
    </div>
  </>
);

// 훅 두 번째 컷 — 위에 보조 줄, 가운데 밝은 대형 카드(대표 응원 + 네 응원 칩)
const CUT = { top: 540, h: 690, left: 60, right: 40 };
const CUT_W = COL - CUT.left - CUT.right;
const CUT_KO = fit([HOOK_CARD.ko], CUT_W, 150);
export const HookCut: React.FC<{ t: number; from: number }> = ({ t, from }) => {
  const p = ramp(t, from - 0.04, 0.28);
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 436, display: 'flex', alignItems: 'center', gap: 18, transform: `translateX(${(1 - p) * 30}px)` }}>
        <div style={{ width: 36, height: 4, background: LIME, flex: 'none' }} />
        <div style={{ ...type('latin', 600, SUB_SIZE, 1.15), color: CREAM }}>{SUB}</div>
      </div>
      <div style={{ position: 'absolute', left: SAFE.left, top: CUT.top, width: COL, height: CUT.h, background: PAPER, color: FOREST, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: 'center center' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 14, background: LIME }} />
        <div style={{ position: 'absolute', left: CUT.left, top: 50, ...type('latin', 600, 48, 1.1), whiteSpace: 'nowrap' }}>{HOOK_CARD.eq}</div>
        <div style={{ position: 'absolute', left: CUT.left, top: 118, ...type('ko', 800, CUT_KO, 1.15), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * bump(t, from + 0.4, 0.6)})` }}>{HOOK_CARD.ko}</div>
        <div style={{ position: 'absolute', left: CUT.left, right: CUT.right, top: 326, height: 1, background: PAPER_HAIR }} />
        <ChipGrid left={CUT.left} top={366} width={CUT_W} h={130} size={60} on={chipOn(t, from + 0.35, 0.5)} />
      </div>
    </>
  );
};
