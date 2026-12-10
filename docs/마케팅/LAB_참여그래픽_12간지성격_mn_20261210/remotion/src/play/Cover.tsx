// 표지 한 장(1080×1920) — 순수 흑 바탕. 글은 모두 x 72~908 · y 285~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { KO } from '../lib/fonts';
import { BRAND, COPY, HANDLE } from './copy';
import { ACCENT, COL, INK, PAPER, SAFE } from './timeline';
import { Line, Row, type } from './ui';

const C = COPY.cover;
const HAIR = 'rgba(250,248,244,0.24)';
const CARD = { top: 820, h: 420, pad: 40 };

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: INK, color: PAPER }}>
    <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 30), letterSpacing: 4 }}>
      <div>{BRAND}</div>
      <div style={{ ...type('latin', 400, 30), letterSpacing: 4, marginRight: -4 }}>{C.tag}</div>
    </Row>
    <Line top={346} color={HAIR} />
    <div style={{ position: 'absolute', left: SAFE.left, top: 345, width: 240, height: 2, background: ACCENT }} />
    <Row top={400} style={{ ...type('latin', 800, 84, 1.05), letterSpacing: '-0.02em' }}>{C.title}</Row>
    <div style={{ position: 'absolute', left: SAFE.left, top: CARD.top, width: COL, height: CARD.h, boxSizing: 'border-box', background: '#141414', border: '1px solid rgba(250,248,244,0.16)' }}>
      <div style={{ position: 'absolute', left: -1, top: -1, bottom: -1, width: 4, background: ACCENT }} />
      <div style={{ position: 'absolute', left: CARD.pad, right: CARD.pad, top: 36, ...type('latin', 500, 32, 1.2) }}>{C.label}</div>
      <div style={{ position: 'absolute', left: CARD.pad, right: CARD.pad, top: 92, ...type('ko', 800, 132, 1.1), letterSpacing: '-0.03em', color: PAPER }}>{C.korean}</div>
      <div style={{ position: 'absolute', left: CARD.pad, right: CARD.pad, top: 250, ...type('latin', 300, 36, 1.2) }}>{C.reading}</div>
      <div style={{ position: 'absolute', left: CARD.pad, right: CARD.pad, top: 330, display: 'flex', gap: 12 }}>
        {C.tags.map((x) => (
          <div key={x.animal} style={{ flex: 1, padding: '12px 0', textAlign: 'center', border: '1px solid rgba(250,248,244,0.16)', ...type('latin', 400, 22, 1.1), whiteSpace: 'nowrap' }}>
            {x.animal}
            {' · '}
            <span style={{ fontFamily: KO, fontWeight: 700 }}>{x.ko}</span>
          </div>
        ))}
      </div>
    </div>
    <Line top={1284} color={HAIR} />
    <Row top={1306} style={type('latin', 300, 32, 1.2)}>{C.sub}</Row>
    <Row top={1360} style={{ ...type('mono', 300, 28), letterSpacing: 2 }}>{HANDLE}</Row>
  </AbsoluteFill>
);
