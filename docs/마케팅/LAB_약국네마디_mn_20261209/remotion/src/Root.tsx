import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './m90/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './m90/data';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m90" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m90-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m90-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
