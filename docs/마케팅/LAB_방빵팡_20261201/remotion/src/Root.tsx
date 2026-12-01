import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './e55/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './e55/data';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e55" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e55-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    <Composition id="e55-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
  </>
);
