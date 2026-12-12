// 영상(Film.tsx) · 첫 장면 포스터(poster.tsx) · 표지(Cover.tsx)가 같이 쓰는 글 · 선 · 머리글 부품
import React from 'react';
import { KO, LATIN, MONO } from '../lib/fonts';
import { COL, SAFE } from './timeline';

const FAMILY = { ko: KO, latin: LATIN, mono: MONO };
/** 글 한 덩이 — 서체 · 굵기 · 크기 */
export const type = (family: keyof typeof FAMILY, weight: number, size: number, lineHeight = 1): React.CSSProperties => ({
  fontFamily: FAMILY[family], fontWeight: weight, fontSize: size, lineHeight, whiteSpace: 'pre-wrap', wordBreak: 'keep-all',
});

/** 안전선 폭에 맞춘 자리 하나(왼쪽 80 · 폭 828) */
export const Row: React.FC<{ top: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, style, children }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, ...style }}>{children}</div>
);

/** 1px 가로선 */
export const Line: React.FC<{ top: number; color: string; left?: number; width?: number; grow?: number }> = ({ top, color, left = SAFE.left, width = COL, grow = 1 }) => (
  <div style={{ position: 'absolute', left, top, width, height: 1, background: color, transformOrigin: 'left center', transform: `scaleX(${grow})` }} />
);

/** 머리글 — 왼쪽 브랜드 · 오른쪽 쪽수, 아래 1px 선과 진행 줄(선택). y 290~344 */
export const Header: React.FC<{ left: string; right?: string; fg: string; hair: string; bar?: { color: string; p: number } }> = ({ left, right, fg, hair, bar }) => (
  <>
    <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: fg }}>
      <span style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{left}</span>
      <span style={{ ...type('mono', 300, 30), letterSpacing: 2 }}>{right ?? ''}</span>
    </Row>
    <Line top={342} color={hair} />
    {bar ? <div style={{ position: 'absolute', left: SAFE.left, top: 341, width: COL * Math.min(1, Math.max(0, bar.p)), height: 3, background: bar.color }} /> : null}
  </>
);

/** 카톡 말풍선 — 둥근 옐로 덩이와 왼쪽 아래 꼬리 */
export const Bubble: React.FC<{ top: number; h: number; color: string; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, h, color, style, children }) => (
  <div style={{ position: 'absolute', left: SAFE.left, top, width: COL, height: h, ...style }}>
    <div style={{ position: 'absolute', left: 64, bottom: -18, width: 48, height: 48, background: color, transform: 'rotate(45deg)', borderRadius: 6 }} />
    <div style={{ position: 'absolute', inset: 0, background: color, borderRadius: 56 }} />
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</div>
  </div>
);
