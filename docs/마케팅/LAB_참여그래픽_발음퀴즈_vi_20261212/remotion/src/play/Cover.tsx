// 표지(1080×1920) — 앱 글자 자리(위 269 · 아래 1428) 안
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND, COPY } from './copy';
import { SAFE } from './timeline';
import { Line, Row, toneOf, type } from './ui';

const tone = toneOf(true);
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={290} style={{ ...type('mono', 300, 30), letterSpacing: 4 }}>{BRAND}</Row>
    <Row top={370} style={{ ...type('latin', 800, 108, 1.02), letterSpacing: '-0.025em', whiteSpace: 'normal', textWrap: 'balance' }}>{COPY.title}</Row>
    {COPY.r1.opts.map((o, k) => (
      <React.Fragment key={o.ko}>
        <Line top={760 + k * 210} color={tone.hair} />
        <div style={{ position: 'absolute', left: SAFE.left, top: 760 + k * 210, height: 210, width: 836, display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 170, ...type('latin', 300, 110) }}>{k + 1}</div><div style={type('ko', 800, 160)}>{o.ko}</div>
          <div style={{ flex: 1, textAlign: 'right', ...type('latin', 500, 48) }}>{o.mn}</div>
        </div>
      </React.Fragment>
    ))}
  </AbsoluteFill>
);
