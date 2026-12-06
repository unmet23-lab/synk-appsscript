import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './m104/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './m104/data';

// m104 = 게시 판(본편 — 몽골 인사 카드 시범 2편이 다 차서 인사 카드 없음) · m104-scene = 한 장면 먼저(글 없음) · m104-cover = 표지
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m104" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m104-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m104-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
