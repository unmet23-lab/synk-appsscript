import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Film, FPS, SceneBare } from './m62/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './m62/data';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m62" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m62-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
  </>
);
