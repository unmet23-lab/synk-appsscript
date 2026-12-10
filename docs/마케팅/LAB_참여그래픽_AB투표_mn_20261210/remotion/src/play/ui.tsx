// 영상(Film.tsx)과 표지(Cover.tsx)가 같이 쓰는 글 · 선 부품
import React from 'react';
import { KO, LATIN, MONO } from '../lib/fonts';
import { ACCENT, CARD_DARK, COL, INK, LEFT, PAPER, WHITE } from './timeline';

export type Tone = { bg: string; fg: string; hair: string; card: string };
export const toneOf = (dark: boolean): Tone => (dark
  ? { bg: INK, fg: PAPER, hair: 'rgba(250,248,244,0.26)', card: CARD_DARK }
  : { bg: PAPER, fg: INK, hair: 'rgba(10,10,10,0.20)', card: WHITE });

const FAMILY = { ko: KO, latin: LATIN, mono: MONO };
/** 글 한 덩이 — 서체 · 굵기 · 크기 · 줄 높이 */
export const type = (family: keyof typeof FAMILY, weight: number, size: number, lineHeight = 1): React.CSSProperties => ({
  fontFamily: FAMILY[family], fontWeight: weight, fontSize: size, lineHeight, whiteSpace: 'pre-wrap',
});

/** 글 기둥에 맞춘 자리 하나 */
export const Row: React.FC<{ top: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, style, children }) => (
  <div style={{ position: 'absolute', left: LEFT, width: COL, top, ...style }}>{children}</div>
);

/** 1px 가로선 */
export const Line: React.FC<{ top: number; color: string }> = ({ top, color }) => (
  <div style={{ position: 'absolute', left: LEFT, top, width: COL, height: 1, background: color }} />
);

/** 번호 배지 — 1px 테두리 모노 글 */
export const Badge: React.FC<{ color: string; size?: number; children: React.ReactNode }> = ({ color, size = 30, children }) => (
  <div style={{ ...type('mono', 500, size), padding: '10px 16px', border: `1px solid ${color}`, letterSpacing: 2 }}>{children}</div>
);

/** VS 배지 */
export const VsBadge: React.FC<{ bg: string; fg: string; border: string; size: number; children: React.ReactNode }> = ({ bg, fg, border, size, children }) => (
  <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: bg, color: fg, border: `1px solid ${border}`, boxSizing: 'border-box', ...type('mono', 500, size * 0.4) }}>{children}</div>
);

/** 카드 왼쪽 빨간 막대 — on 0~1로 위에서 아래로 켜진다 */
export const Bar: React.FC<{ width: number; on?: number }> = ({ width, on = 1 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
);
