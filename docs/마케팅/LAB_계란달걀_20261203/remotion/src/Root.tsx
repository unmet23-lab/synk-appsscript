import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './e60/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './e60/data';

// LAB 영어 E60 「계란 · 달걀」(12-03) — 편 전체를 영상으로. 본편 e60 · 표지 e60-cover · 장면 심사용 e60-scene(글 없이 소리째)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e60" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e60-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    <Composition id="e60-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
  </>
);
