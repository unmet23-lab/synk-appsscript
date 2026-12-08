import React from 'react';
import { Composition } from 'remotion';
import { NoctinA, TOTAL_FRAMES, FPS } from './NoctinA';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="noctin-a-mn"
    component={NoctinA}
    durationInFrames={TOTAL_FRAMES}
    fps={FPS}
    width={1080}
    height={1920}
  />
);
