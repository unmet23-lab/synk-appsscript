import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { Film as Film2 } from './name2/Film';
import { FPS, TOTAL_FRAMES as TOTAL_FRAMES2 } from './name2/timeline';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="name-mn-v2" component={Film2} durationInFrames={TOTAL_FRAMES2} fps={FPS} width={1080} height={1920} />
  </>
);
