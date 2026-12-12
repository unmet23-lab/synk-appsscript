// 영상(Film.tsx)과 표지(Cover.tsx)가 같이 쓰는 글 · 선 부품과 글 너비 어림
import React from 'react';
import { KO, LATIN, MONO } from '../lib/fonts';
import { COL, SAFE } from './timeline';

const FAMILY = { ko: KO, latin: LATIN, mono: MONO };
/** 글 한 덩이 — 서체 · 굵기 · 크기 */
export const type = (family: keyof typeof FAMILY, weight: number, size: number, lineHeight = 1): React.CSSProperties => ({
  fontFamily: FAMILY[family], fontWeight: weight, fontSize: size, lineHeight, whiteSpace: 'pre-wrap', wordBreak: 'keep-all',
});

/** 안전선 폭에 맞춘 자리 하나(왼쪽 72 · 폭 836) */
export const Row: React.FC<{ top: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, style, children }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, ...style }}>{children}</div>
);

/** 1px 가로선 */
export const Line: React.FC<{ top: number; color: string; left?: number; width?: number; grow?: number }> = ({ top, color, left = SAFE.left, width = COL, grow = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height: 1, background: color, transformOrigin: 'left center', transform: `scaleX(${grow})` }} />
);

// 글 너비 어림(em) — 굵은 SUIT 한글 0.96, 굵은 Inter Tight 키릴 · 라틴 0.6(대문자 0.7), 빈칸 0.3, 문장부호 0.34. 넉넉하게 잡는다.
const em = (text: string) => {
  let w = 0;
  for (const ch of text) {
    if (/[가-힣]/.test(ch)) w += 0.96;
    else if (ch === ' ') w += 0.3;
    else if (/[!?.,·:]/.test(ch)) w += 0.34;
    else if (ch !== ch.toLowerCase()) w += 0.7;
    else w += 0.6;
  }
  return w;
};
/** 한 줄로 width 안에 들어가는 가장 큰 크기(max 이하) — 여러 글이면 가장 긴 글에 맞춘다 */
export const fit = (texts: readonly string[], width: number, max: number) =>
  Math.floor(Math.min(max, ...texts.map((t) => width / em(t))));
/** 낱말 단위로 줄을 바꿔도 되는 글 — 한 줄로 min 이상 들어가면 한 줄, 아니면 두 줄(낱말 기준) 크기 */
export const fitChip = (texts: readonly string[], width: number, max: number, min: number, twoLineMax: number) => {
  const one = fit(texts, width, max);
  if (one >= min) return { size: one, wrap: false };
  const words = texts.flatMap((t) => t.split(' '));
  return { size: fit(words, width, twoLineMax), wrap: true };
};
