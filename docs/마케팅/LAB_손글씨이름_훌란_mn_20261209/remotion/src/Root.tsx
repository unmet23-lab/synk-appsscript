import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { Film } from './name/Film';
import { FPS, TOTAL_FRAMES } from './name/timeline';

// LAB 손글씨이름 틀 — 이름 · 음절은 ./name/config.ts(새편.mjs가 편마다 찍는다)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="name-mn" component={Film} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
  </>
);
