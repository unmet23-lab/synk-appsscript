import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { Cover } from './play/Cover';
import { Film } from './play/Film';
import { TOTAL_FRAMES } from './play/timeline';

// LAB 참여그래픽 「3초발음퀴즈」 2편 몽골어 — 영상 play-mn(23.0초 = 690프레임 · 30fps) · 표지 cover-mn(한 장)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="play-mn" component={Film} durationInFrames={TOTAL_FRAMES} fps={30} width={1080} height={1920} />
    <Composition id="cover-mn" component={Cover} durationInFrames={1} fps={30} width={1080} height={1920} />
  </>
);
