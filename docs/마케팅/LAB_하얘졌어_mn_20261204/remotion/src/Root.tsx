import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare } from './m100/Film';
import { FILM, fr, SCENE_FROM, SCENE_TO } from './m100/data';
import { FilmGreet, GREET_SEC } from './m100/Greeting';

// m100 = 게시 판(몽골 인사 카드 시범 + 본편) · m100-film = 본편만(나라 판본 · 비교의 기준 — 몽골 인사가 섞이지 않는다)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m100" component={FilmGreet} durationInFrames={fr(GREET_SEC) + fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m100-film" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m100-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m100-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
