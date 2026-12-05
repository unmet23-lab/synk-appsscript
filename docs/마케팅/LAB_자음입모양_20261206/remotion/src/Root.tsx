import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './e56/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './e56/data';

// LAB 영어 E56 「ㄱ ㄴ ㅁ ㅅ ㅇ — 입 모양 글자 다섯」(12-06) — 정지 그림 판(Flow 막힘). 본편 e56 · 표지 e56-cover · 장면 심사용 e56-scene(말풍선 없이 소리째)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e56" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e56-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    <Composition id="e56-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
  </>
);
