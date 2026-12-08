import React from 'react';
import { Composition } from 'remotion';
import { NoctinTeaser, FPS, TOTAL_FRAMES } from './NoctinTeaser';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="noctin-debut-teaser"
      component={NoctinTeaser}
      durationInFrames={Math.max(24, TOTAL_FRAMES)}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
