// 표지 한 장(1080×1920) — 순수 흑 바탕. 글은 모두 x 72~908 · y 285~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { COPY } from './copy';
import { INK, PAPER } from './timeline';
import { Line, Row, type } from './ui';

const C = COPY.cover;
const HAIR = 'rgba(250,248,244,0.24)';

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: INK, color: PAPER }}>
    <Row top={296} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <div style={{ ...type('mono', 500, 34), letterSpacing: 4 }}>{C.brand}</div>
      <div style={{ ...type('latin', 600, 34), letterSpacing: 3, marginRight: -3 }}>{C.tag}</div>
    </Row>
    <Line top={360} color={HAIR} />
    <Row top={424} style={{ ...type('latin', 800, 156, 1.1), letterSpacing: '-0.035em', whiteSpace: 'nowrap' }}>{C.types}</Row>
    <Row top={632} style={{ ...type('ko', 700, 55, 1.2), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{C.words}</Row>
    <Line top={756} color={HAIR} />
    <Row top={820} style={{ ...type('latin', 800, 104, 1.06), letterSpacing: '-0.025em' }}>{C.title}</Row>
    <Line top={1330} color={HAIR} />
  </AbsoluteFill>
);
