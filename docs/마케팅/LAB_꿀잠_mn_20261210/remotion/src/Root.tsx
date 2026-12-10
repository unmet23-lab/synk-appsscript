import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './m103/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './m103/data';

// m103 = 게시 판(본편) · m103-scene = 한 장면 먼저(글 없음) · m103-cover = 표지
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m103" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m103-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m103-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
