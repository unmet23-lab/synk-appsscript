// 표지 한 장(1080×1920) — 순수 흑 바탕. 글은 모두 x 72~908 · y 290~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { KO } from '../lib/fonts';
import { BRAND, COPY } from './copy';
import { ACCENT, SAFE } from './timeline';
import { Line, mixed, Row, toneOf, type } from './ui';

const tone = toneOf(true);
const C = COPY.cover;

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={292} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 28), letterSpacing: 4 }}>
      <div>{BRAND}</div>
      <div style={{ marginRight: -4 }}>{mixed(C.tag)}</div>
    </Row>
    <Line top={346} color={tone.hair} />
    <div style={{ position: 'absolute', left: SAFE.left, top: 345, width: 240, height: 2, background: ACCENT }} />
    <Row top={430}>
      <div style={{ position: 'relative', paddingLeft: 36 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: ACCENT }} />
        <div style={{ ...type('latin', 800, 72, 1.1), letterSpacing: '-0.02em' }}>{C.quote}</div>
      </div>
    </Row>
    <Row top={720}>
      <div style={{ position: 'relative', background: tone.card, border: `1px solid ${tone.hair}`, padding: '64px 52px 60px 60px' }}>
        <div style={{ ...type('ko', 800, 168, 1.05), whiteSpace: 'nowrap', letterSpacing: '-0.04em' }}>{C.ko}</div>
        <div style={{ ...type('latin', 300, 56, 1.2), marginTop: 22 }}>{C.cyrl}</div>
      </div>
    </Row>
    <Line top={1230} color={tone.hair} />
    <Row top={1268} style={type('latin', 400, 44, 1.2)}>
      {C.miniLabel}{' '}<span style={{ fontFamily: KO, fontWeight: 800 }}>{C.miniKo}</span>
    </Row>
  </AbsoluteFill>
);
