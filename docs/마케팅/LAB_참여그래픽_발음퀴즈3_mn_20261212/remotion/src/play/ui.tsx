// 영상(Film.tsx)과 표지(Cover.tsx)가 같이 쓰는 글 · 선 · 머리글 부품
import React from 'react';
import { KO, LATIN, MONO } from '../lib/fonts';
import { COL, INK, PAPER, SAFE, WHITE } from './timeline';

export type Tone = { bg: string; fg: string; hair: string; dim: string };
export const toneOf = (dark: boolean): Tone =>
  dark
    ? { bg: INK, fg: WHITE, hair: 'rgba(255,255,255,0.24)', dim: 'rgba(255,255,255,0.56)' }
    : { bg: PAPER, fg: INK, hair: 'rgba(10,10,10,0.20)', dim: 'rgba(10,10,10,0.52)' };

const FAMILY = { ko: KO, latin: LATIN, mono: MONO };
/** 글 한 덩이 — 서체 · 굵기 · 크기. 빈칸 두 개(「1  굴」)도 문구표 그대로 보이게 pre-wrap을 쓴다 */
export const type = (family: keyof typeof FAMILY, weight: number, size: number, lineHeight = 1): React.CSSProperties => ({
  fontFamily: FAMILY[family], fontWeight: weight, fontSize: size, lineHeight, whiteSpace: 'pre-wrap',
});

/** 안전선 폭에 맞춘 자리 하나(왼쪽 72 · 폭 836) */
export const Row: React.FC<{ top: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, style, children }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, ...style }}>{children}</div>
);

/** 1px 가로선 */
export const Line: React.FC<{ top: number; color: string; left?: number; width?: number; grow?: number }> = ({ top, color, left = SAFE.left, width = COL, grow = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height: 1, background: color, transformOrigin: 'left center', transform: `scaleX(${grow})` }} />
);

/** 머리글 — 왼쪽 이름 · 오른쪽 쪽수, 아래 1px 선. y 292~322(안전선 280 아래) */
export const HEAD_TOP = 292;
export const Header: React.FC<{ left: string; right: string; tone: Tone; leftFamily?: 'mono' | 'latin' }> = ({ left, right, tone, leftFamily = 'mono' }) => (
  <>
    <Row top={HEAD_TOP} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <span style={leftFamily === 'mono' ? { ...type('mono', 500, 30), letterSpacing: 4 } : type('latin', 700, 36)}>{left}</span>
      <span style={{ ...type('mono', 300, 30), letterSpacing: 2 }}>{right}</span>
    </Row>
    <Line top={348} color={tone.hair} />
  </>
);
