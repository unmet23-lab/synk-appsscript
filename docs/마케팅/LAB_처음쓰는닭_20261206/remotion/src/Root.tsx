import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import './lib/편서체';
import { Cover, Film, FPS, SceneBare } from './e59/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './e59/data';

// LAB 영어 E59 「처음 쓰는 닭 — 받침이 둘」(12-06) — 정지 그림 판(Flow 막힘). 본편 e59 · 표지 e59-cover · 장면 심사용 e59-scene(말풍선 없이 소리째)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e59" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="e59-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    <Composition id="e59-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
  </>
);
