import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { CONFIG } from './play/config';
import { Cover } from './play/Cover';
import { Film } from './play/Film';
import { TOTAL_FRAMES } from './play/timeline';

// LAB 참여그래픽 · 댓글참여 틀 — 형식 · 포맷 · 언어 · 내용은 ./play/config.ts(새편.mjs가 편마다 찍는다). 구성 이름은 영상 play-<언어> · 표지 cover-<언어>(한 장).
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id={`play-${CONFIG.lang}`} component={Film} durationInFrames={TOTAL_FRAMES} fps={30} width={1080} height={1920} />
    <Composition id={`cover-${CONFIG.lang}`} component={Cover} durationInFrames={1} fps={30} width={1080} height={1920} />
  </>
);
