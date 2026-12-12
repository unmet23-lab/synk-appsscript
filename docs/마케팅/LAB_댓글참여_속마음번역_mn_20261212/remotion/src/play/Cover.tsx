// 표지 한 장(1080×1920) — 순수 흑 바탕. 글은 모두 x 72~908 · y 285~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND, C1, C2, SUB, TITLE } from './copy';
import { ACCENT, DIM, HAIR, INK, SAFE, WHITE } from './timeline';
import { Line, Row, type } from './ui';

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: INK, color: WHITE }}>
    <Row top={296} style={{ ...type('mono', 500, 34), letterSpacing: 4 }}>{BRAND}</Row>
    <Line top={360} color={HAIR} />
    <Row top={420} style={{ ...type('latin', 800, 112, 1.04), letterSpacing: '-0.03em' }}>{TITLE}</Row>
    <Row top={790} style={{ ...type('latin', 400, 44, 1.2), color: DIM }}>{SUB}</Row>
    <Line top={880} color={HAIR} />
    {[C1, C2].map((c, k) => (
      <Row key={c.no} top={930 + k * 170} style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
        <div style={{ width: 10, height: 110, background: ACCENT, opacity: k ? 0.55 : 1 }} />
        <div style={{ ...type('ko', 800, 72, 1.1), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{c.ko}</div>
      </Row>
    ))}
    <Line top={1330} color={HAIR} left={SAFE.left} />
  </AbsoluteFill>
);
