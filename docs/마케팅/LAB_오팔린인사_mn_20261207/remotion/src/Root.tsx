import React from 'react';
import { Composition } from 'remotion';
import { OpalinIntro, TOTAL_FRAMES, FPS } from './OpalinIntro';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="opalin-intro-mn"
    component={OpalinIntro}
    durationInFrames={TOTAL_FRAMES}
    fps={FPS}
    width={1080}
    height={1920}
  />
);
