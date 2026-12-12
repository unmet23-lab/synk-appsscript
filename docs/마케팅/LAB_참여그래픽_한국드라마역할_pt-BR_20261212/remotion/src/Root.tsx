import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { FPS } from "./film/timeline";
import { CONFIG } from './play/config';
import { Cover } from './play/Cover';
import { Film } from './play/Film';
import { TOTAL_FRAMES } from './play/timeline';

// 영상 play-<언어>(길이는 실측 음원으로 계산 — play/timeline.ts TOTAL_FRAMES) · 표지 cover-<언어>(한 장). pt-BR처럼 하이픈이 든 이름도 Remotion 컴포지션 ID로 쓸 수 있다.
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id={`play-${CONFIG.lang}`} component={Film} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
    <Composition id={`cover-${CONFIG.lang}`} component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
