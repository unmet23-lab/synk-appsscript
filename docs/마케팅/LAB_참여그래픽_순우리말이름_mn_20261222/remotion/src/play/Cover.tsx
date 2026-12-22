// 표지 한 장(1080×1920) — 첫 장면에서 두 돌림판이 멎은 순간(색은 config.ts PALETTE). 글은 모두 x 72~908 · y 280~1410 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND } from './copy';
import { ReelHook } from './Reel';
import { CREAM, HOOK_TOP } from './timeline';
import { Line, Row, type } from './ui';

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: HOOK_TOP, color: CREAM }}>
    <ReelHook t={2.3} />
    <Row top={290} style={{ ...type('mono', 500, 28), letterSpacing: 4, color: CREAM }}>{BRAND}</Row>
    <Line top={342} color="rgba(255,255,255,0.22)" />
  </AbsoluteFill>
);
