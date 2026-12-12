// 표지 한 장(1080×1920) — 첫 장면과 같은 2분할 포스터(위 순흑 · 아래 종이 · 경계 4px 레드). 글은 모두 x 72~908 · y 285~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND } from './copy';
import { HookBg, HookPoster } from './poster';
import { CREAM } from './timeline';
import { Line, Row, type } from './ui';

export const Cover: React.FC = () => (
  <AbsoluteFill>
    <HookBg />
    <Row top={290} style={{ ...type('mono', 500, 28), letterSpacing: 4, color: CREAM }}>{BRAND}</Row>
    <Line top={342} color="rgba(255,255,255,0.22)" />
    <HookPoster />
  </AbsoluteFill>
);
