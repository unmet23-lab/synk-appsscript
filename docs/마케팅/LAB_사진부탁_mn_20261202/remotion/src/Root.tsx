import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { CoverFrame, Film, FPS, SceneBare } from './m94/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './m94/data';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m94" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m94-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    {/* 표지 한 장 — 화면글검사는 영상 길이와 같은 m94를 고른다 */}
    <Composition id="m94-cover" component={CoverFrame} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
