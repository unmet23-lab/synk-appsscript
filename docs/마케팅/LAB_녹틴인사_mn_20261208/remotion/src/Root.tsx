import React from 'react';
import { Composition } from 'remotion';
import { BoygroupIntro, TOTAL_FRAMES, FPS } from './BoygroupIntro';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="noctin-intro-mn"
    component={BoygroupIntro}
    durationInFrames={TOTAL_FRAMES}
    fps={FPS}
    width={1080}
    height={1920}
  />
);
