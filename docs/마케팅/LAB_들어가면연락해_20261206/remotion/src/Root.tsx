import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './e61/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './e61/data';

// e61 = 게시 판(본편 · 영어 @synklabusa — 인사 카드 없음) · e61-scene = 한 장면 먼저(글 없음) · e61-cover = 표지
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e61" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e61-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e61-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
