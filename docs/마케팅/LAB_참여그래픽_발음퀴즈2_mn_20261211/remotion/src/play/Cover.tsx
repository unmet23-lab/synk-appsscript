// 표지(1080×1920, 종이 #FAF8F4) — 글 · 칩 모두 x 72~908 · y 280~1410 안
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND, COPY } from './copy';
import { ACCENT, COL, SAFE } from './timeline';
import { Line, Row, toneOf, type } from './ui';

const tone = toneOf(false);
const CHIP = 150, CHIP_GAP = 28;

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={296} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <span style={{ ...type('mono', 500, 32), letterSpacing: 4 }}>{BRAND}</span>
      <span style={type('latin', 600, 36)}>{COPY.cover.part}</span>
    </Row>
    <Line top={356} color={tone.hair} />
    <Row top={430} style={{ textAlign: 'center', ...type('ko', 800, 160, 1.1), letterSpacing: '-0.02em' }}>{COPY.hook.teaser[0]}</Row>
    <div style={{ position: 'absolute', left: SAFE.left + (COL - 180) / 2, top: 646, width: 180, height: 4, background: ACCENT }} />
    <Row top={690} style={{ textAlign: 'center', ...type('ko', 800, 160, 1.1), letterSpacing: '-0.02em' }}>{COPY.hook.teaser[1]}</Row>
    <Line top={920} color={tone.hair} />
    <Row top={970} style={{ ...type('latin', 800, 88, 1.04), letterSpacing: '-0.025em', whiteSpace: 'normal' }}>{COPY.cover.title}</Row>
    <div style={{ position: 'absolute', left: SAFE.left, top: 1230, width: COL, height: CHIP, display: 'flex', alignItems: 'center', gap: CHIP_GAP }}>
      {COPY.cover.chips.map((c) => (
        <div key={c} style={{ width: CHIP, height: CHIP, boxSizing: 'border-box', border: `1px solid ${tone.fg}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 300, 76) }}>{c}</div>
      ))}
      <div style={{ ...type('latin', 800, 110), marginLeft: 12 }}>{COPY.cover.mark}</div>
    </div>
  </AbsoluteFill>
);
