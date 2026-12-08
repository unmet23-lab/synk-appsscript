import React from 'react';
import { Composition } from 'remotion';
import { RivetDaebak, FPS, TOTAL_FRAMES } from './RivetDaebak';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="rivet-daebak-mn"
      component={RivetDaebak}
      durationInFrames={Math.max(24, TOTAL_FRAMES)}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
