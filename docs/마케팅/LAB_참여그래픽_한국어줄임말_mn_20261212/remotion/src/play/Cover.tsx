// 표지(1080×1920) — 첫 장면과 같은 2분할 포스터(위 차콜 · 아래 순백 · 경계 4px 카톡 옐로). 글은 모두 x 72~908 · y 290~1340 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { HookBg, HookHeader, HookPoster } from './poster';

export const Cover: React.FC = () => (
  <AbsoluteFill>
    <HookBg />
    <HookHeader />
    <HookPoster />
  </AbsoluteFill>
);
