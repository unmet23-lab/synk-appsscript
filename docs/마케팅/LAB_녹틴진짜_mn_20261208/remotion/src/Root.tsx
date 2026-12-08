import React from 'react';
import { Composition } from 'remotion';
import { NoctinJinjja, TOTAL_FRAMES, FPS } from './NoctinJinjja';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="noctin-jinjja-mn"
    component={NoctinJinjja}
    durationInFrames={TOTAL_FRAMES}
    fps={FPS}
    width={1080}
    height={1920}
  />
);
