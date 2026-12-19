import React from 'react';
import { Composition, Still } from 'remotion';
import './lib/fonts';
import { FPS } from './m116/data';
import { Cover, Film, Pack, TOTAL_FRAMES } from './m116/Film';
import MN from './m116/판본/MN.json';

// LAB 몽골 M116 「층 노래」(12-22 21:00) — m116 = 몽골 게시 판
const p = MN as unknown as Pack;
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m116" component={Film} defaultProps={{ p }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
    <Still id="m116-cover" component={Cover} defaultProps={{ p }} width={1080} height={1920} />
  </>
);
