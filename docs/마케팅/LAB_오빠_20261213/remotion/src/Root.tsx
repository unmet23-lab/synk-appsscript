import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './e65/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './e65/data';

// e65 = 게시 판(본편) · e65-scene = 한 장면 먼저(글 없음) · e65-cover = 표지
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e65" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e65-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e65-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
