import React from 'react';
import { Composition } from 'remotion';
import { NoctinGwaenchana, FPS, TOTAL_FRAMES } from './NoctinGwaenchana';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="noctin-gwaenchana-mn"
      component={NoctinGwaenchana}
      durationInFrames={Math.max(24, TOTAL_FRAMES)}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
