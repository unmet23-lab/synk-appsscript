import React from 'react';
import { Composition } from 'remotion';
import { NoctinEarTest, FPS, TOTAL_FRAMES } from './NoctinEarTest';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="noctin-eartest-mn"
      component={NoctinEarTest}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
