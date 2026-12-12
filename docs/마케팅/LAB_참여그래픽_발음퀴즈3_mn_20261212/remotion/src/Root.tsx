import './lib/fonts';
import React from 'react';
import { Composition, Still } from 'remotion';
import { FPS } from './film/timeline';
import { Cover } from './play/Cover';
import { Film } from './play/Film';
import { TOTAL_FRAMES } from './play/timeline';

// LAB 참여그래픽 「3초 듣기 시험」 3편 몽골어 — 영상 play-mn(31.6초 = 948프레임 · 30fps) · 표지 cover-mn(한 장 1080×1920)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="play-mn" component={Film} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
    <Still id="cover-mn" component={Cover} width={1080} height={1920} />
  </>
);
