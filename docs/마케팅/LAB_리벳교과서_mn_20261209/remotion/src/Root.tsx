import React from 'react';
import { Composition } from 'remotion';
import { RivetTextbook, FPS, TOTAL_FRAMES } from './RivetTextbook';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="rivet-textbook-mn"
      component={RivetTextbook}
      durationInFrames={Math.max(24, TOTAL_FRAMES)}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
