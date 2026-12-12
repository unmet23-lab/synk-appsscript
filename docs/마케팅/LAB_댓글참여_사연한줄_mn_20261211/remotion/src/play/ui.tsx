// 영상(Film.tsx)과 표지(Cover.tsx)가 같이 쓰는 글 · 선 부품
import React from 'react';
import { KO, LATIN, MONO } from '../lib/fonts';
import { COL, INK, PAPER, SAFE, WHITE } from './timeline';

export type Tone = { bg: string; fg: string; hair: string; card: string };
export const toneOf = (dark: boolean): Tone =>
  dark ? { bg: INK, fg: WHITE, hair: 'rgba(255,255,255,0.24)', card: '#141414' } : { bg: PAPER, fg: INK, hair: 'rgba(10,10,10,0.20)', card: WHITE };

const FAMILY = { ko: KO, latin: LATIN, mono: MONO };
/** 글 한 덩이 — 서체 · 굵기 · 크기 */
export const type = (family: keyof typeof FAMILY, weight: number, size: number, lineHeight = 1): React.CSSProperties => ({
  fontFamily: FAMILY[family], fontWeight: weight, fontSize: size, lineHeight, whiteSpace: 'pre-wrap',
});

/** DM Mono에는 키릴 · 화살표 · 곱셈표가 없다 — 그 글자만 Inter Tight로 보인다(다른 서체로 새지 않게) */
export const mixed = (text: string) =>
  text.split(/(→|×|[А-Яа-яЁёӨөҮү]+(?: [А-Яа-яЁёӨөҮү]+)*)/).map((part, k) => (k % 2 ? <span key={k} style={{ fontFamily: LATIN }}>{part}</span> : part));

/** 안전선 폭에 맞춘 자리 하나(왼쪽 72 · 폭 836) */
export const Row: React.FC<{ top: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, style, children }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, ...style }}>{children}</div>
);

/** 1px 가로선 */
export const Line: React.FC<{ top: number; color: string; left?: number; width?: number; grow?: number }> = ({ top, color, left = SAFE.left, width = COL, grow = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height: 1, background: color, transformOrigin: 'left center', transform: `scaleX(${grow})` }} />
);
