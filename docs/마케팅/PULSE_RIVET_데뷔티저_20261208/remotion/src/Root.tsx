import React from 'react';
import { Composition } from 'remotion';
import { RivetTeaser, FPS, TOTAL_FRAMES } from './RivetTeaser';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="rivet-debut-teaser"
      component={RivetTeaser}
      durationInFrames={Math.max(24, TOTAL_FRAMES)}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
