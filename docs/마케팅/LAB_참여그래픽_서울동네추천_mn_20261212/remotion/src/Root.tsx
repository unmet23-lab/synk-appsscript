import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { FPS } from './film/timeline';
import { CONFIG } from './play/config';
import { Cover } from './play/Cover';
import { Film } from './play/Film';
import { TOTAL_FRAMES } from './play/timeline';

// LAB 참여그래픽 「서울 동네 추천 조합표」 몽골어 — 영상 play-mn(37.3초 · 1119프레임 · 30fps) · 표지 cover-mn(한 장, 첫 장면과 같은 포스터)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id={`play-${CONFIG.lang}`} component={Film} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
    <Composition id={`cover-${CONFIG.lang}`} component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
