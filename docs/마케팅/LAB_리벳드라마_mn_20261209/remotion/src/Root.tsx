import React from 'react';
import { Composition } from 'remotion';
import { RivetDrama, FPS, TOTAL_FRAMES } from './RivetDrama';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="rivet-drama-mn"
      component={RivetDrama}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1080}
      height={1920}
    />
  );
};
