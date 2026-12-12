// 첫 장면 포스터 — 영상 첫 장면 앞부분(Film.tsx Hook, HOOK_CUT 전)과 표지(Cover.tsx)가 같은 그림을 쓴다(첫 장면 = 표지).
// HOOK_CUT부터 훅 끝까지는 두 번째 컷(HookCut — 풀스크린 카톡 옐로 + 대형 다크 채팅 버블 셋)으로 바뀐다.
// 위 52% 스튜디오 차콜 #1A1D24에 흰 큰 질문, 경계 4px 카톡 옐로 #FEE500, 아래 48% 순백 #FFFFFF에 옐로 말풍선과 검은 초성 칩 셋.
import React from 'react';
import { AbsoluteFill, Easing, interpolate } from 'remotion';
import { BRAND, HOOK_CHIPS, HOOK_TITLE, SEP } from './copy';
import { CHARCOAL, COL, HOOK_SPLIT, INK, KAKAO, SAFE, WHITE } from './timeline';
import { Bubble, Header, Row, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const BACK = Easing.out(Easing.back(1.7));
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number | undefined, t0: number): React.CSSProperties => {
  if (t === undefined) return {};
  const p = ramp(t, t0, 0.35);
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};

/** 위아래 두 색 덩이 + 경계 줄(선택) */
export const SplitBg: React.FC<{ at: number; top: string; bottom: string; line?: { color: string; h: number } }> = ({ at, top, bottom, line }) => (
  <AbsoluteFill>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: at, background: top }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: at, bottom: 0, background: bottom }} />
    {line ? <div style={{ position: 'absolute', left: 0, right: 0, top: at - line.h / 2, height: line.h, background: line.color }} /> : null}
  </AbsoluteFill>
);

export const HookBg: React.FC = () => <SplitBg at={HOOK_SPLIT} top={CHARCOAL} bottom={WHITE} line={{ color: KAKAO, h: 4 }} />;
export const HookHeader: React.FC = () => <Header left={BRAND} fg={WHITE} hair="rgba(255,255,255,0.22)" />;

/** 입력 중 점 셋 — t가 있으면 차례로 깜빡이고, 없으면(표지) 그대로 선다 */
const Typing: React.FC<{ t?: number }> = ({ t }) => (
  <div style={{ position: 'absolute', left: SAFE.left, top: 860, width: 150, height: 76, borderRadius: 38, border: `2px solid ${KAKAO}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, ...rise(t, 0.6) }}>
    {[0, 1, 2].map((k) => (
      <div key={k} style={{ width: 16, height: 16, borderRadius: 8, background: KAKAO, opacity: t === undefined ? 1 - 0.25 * k : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2.4 - k * 0.9)) }} />
    ))}
  </div>
);

/** 첫 장면 글 — t를 주면 질문이 떠오르고 칩이 차례로 튀어나와 다시 하나씩 켜지며, 없으면(표지) 다 놓인 채 멈춰 있다 */
export const HookPoster: React.FC<{ t?: number; pops?: number[]; lights?: number[] }> = ({ t, pops = [], lights = [] }) => {
  const chip = { w: 220, h: 176 };
  return (
    <>
      <Row top={430} style={{ ...type('latin', 800, 96, 1.06), letterSpacing: '-0.025em', color: WHITE, ...rise(t, 0.05) }}>{HOOK_TITLE}</Row>
      <Typing t={t} />
      <Bubble top={1080} h={250} color={KAKAO} style={rise(t, 0.8)}>
        {HOOK_CHIPS.map((c, k) => {
          const t0 = pops[k] ?? 0;
          const p = t === undefined ? 1 : interpolate(t, [t0 - 0.03, t0 + 0.3], [0, 1], { ...clamp, easing: BACK });
          const l = t === undefined ? 0 : Math.sin(Math.PI * interpolate(t, [lights[k] ?? 0, (lights[k] ?? 0) + 0.5], [0, 1], clamp));
          return (
            <React.Fragment key={c}>
              {k > 0 ? <span style={{ ...type('latin', 800, 64), color: INK, margin: '0 14px', opacity: p }}>{SEP}</span> : null}
              <div style={{ width: chip.w, height: chip.h, borderRadius: 32, background: `rgba(255,255,255,${0.5 + 0.5 * l})`, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${(0.6 + 0.4 * p) * (1 + 0.06 * l)})` }}>
                <span style={{ ...type('ko', 800, 112), letterSpacing: '-0.02em', color: INK, whiteSpace: 'nowrap' }}>{c}</span>
              </div>
            </React.Fragment>
          );
        })}
      </Bubble>
    </>
  );
};

// 훅 두 번째 컷 — 화면 전체 카톡 옐로 #FEE500 위에 대형 다크 채팅 버블 셋(ㅇㅋ · ㅈㅅ · ㄱㅅ)이 왼쪽 · 오른쪽을 번갈아 쌓인다.
// 버블 410~660 · 720~970 · 1030~1280(물결 ±24 넣어도 1304), 글은 x 80~908 안. 버블은 처음에 흐리게 섰다가 lights에 맞춰 하나씩 크게 튀며 점등된다.
const CUT_BUBBLE = { top: 410, h: 250, gap: 60, w: 620 };
const CUT_HAIR = 'rgba(25,25,25,0.24)';
export const HookCutBg: React.FC = () => <AbsoluteFill style={{ background: KAKAO }} />;
export const HookCutHeader: React.FC = () => <Header left={BRAND} fg={INK} hair={CUT_HAIR} />;

export const HookCut: React.FC<{ t: number; pops: readonly number[]; lights: readonly number[] }> = ({ t, pops, lights }) => (
  <>
    {HOOK_CHIPS.map((c, k) => {
      const right = k % 2 === 1;
      const p = interpolate(t, [pops[k] - 0.03, pops[k] + 0.32], [0, 1], { ...clamp, easing: BACK });
      const on = ramp(t, lights[k], 0.18);
      const hit = Math.sin(Math.PI * interpolate(t, [lights[k], lights[k] + 0.45], [0, 1], clamp));
      const left = right ? SAFE.left + COL - CUT_BUBBLE.w : SAFE.left;
      return (
        <div key={c} style={{ position: 'absolute', left, top: CUT_BUBBLE.top + k * (CUT_BUBBLE.h + CUT_BUBBLE.gap), width: CUT_BUBBLE.w, height: CUT_BUBBLE.h, opacity: Math.min(1, p * 1.5), transform: `translateX(${(1 - p) * (right ? 160 : -160)}px) scale(${(0.7 + 0.3 * p) * (1 + 0.12 * hit)})`, transformOrigin: right ? 'right center' : 'left center' }}>
          <div style={{ position: 'absolute', [right ? 'right' : 'left']: 64, bottom: -18, width: 48, height: 48, background: INK, transform: 'rotate(45deg)', borderRadius: 6 }} />
          <div style={{ position: 'absolute', inset: 0, background: INK, borderRadius: 64 }} />
          <div style={{ position: 'absolute', inset: -10, borderRadius: 74, boxSizing: 'border-box', border: `6px solid ${WHITE}`, opacity: 0.9 * hit }} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ ...type('ko', 800, 168), letterSpacing: '-0.02em', color: KAKAO, whiteSpace: 'nowrap', opacity: 0.38 + 0.62 * on }}>{c}</span>
          </div>
        </div>
      );
    })}
  </>
);
