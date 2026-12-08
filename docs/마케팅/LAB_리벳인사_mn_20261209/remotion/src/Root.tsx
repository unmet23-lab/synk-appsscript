import React from 'react';
import { Composition } from 'remotion';
import { RivetIntro, FPS, TOTAL_FRAMES } from './RivetIntro';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="rivet-intro-mn"
      component={RivetIntro}
      durationInFrames={Math.max(24, TOTAL_FRAMES)}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
