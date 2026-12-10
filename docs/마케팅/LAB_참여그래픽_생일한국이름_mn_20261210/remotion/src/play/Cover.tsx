// 표지 한 장(1080×1920) — 순수 흑 바탕. 글은 모두 x 72~908 · y 150~1580 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND, COPY } from './copy';
import { ACCENT, SAFE } from './timeline';
import { Line, Row, toneOf, type } from './ui';

const tone = toneOf(true);
const C = COPY.cover;

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={170} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 30), letterSpacing: 4 }}>
      <div>{BRAND}</div>
      <div style={{ marginRight: -4 }}>{C.date}</div>
    </Row>
    <Line top={228} color={tone.hair} />
    <div style={{ position: 'absolute', left: SAFE.left, top: 227, width: 240, height: 2, background: ACCENT }} />
    <Row top={340} style={{ ...type('latin', 800, 96, 1.05), letterSpacing: '-0.02em' }}>{C.title}</Row>
    <Line top={860} color={tone.hair} />
    <Row top={920} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <div style={{ ...type('mono', 300, 76), letterSpacing: 2 }}>{C.date}</div>
      <div style={{ ...type('ko', 800, 148), letterSpacing: '-0.03em' }}>{C.name}</div>
    </Row>
    <Row top={1110} style={{ ...type('latin', 300, 42, 1.2), textAlign: 'right' }}>{C.reading}</Row>
    <Line top={1460} color={tone.hair} />
    <Row top={1492} style={type('latin', 300, 32, 1.2)}>{C.rule}</Row>
  </AbsoluteFill>
);
