import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Film, FPS, SceneBare, TOTAL_FRAMES } from './m79/Film';
import { FilmGreet, greetFrames } from './m79/Greeting';
import { fr, SCENE_FROM, SCENE_TO } from './m79/data';
import { 판본들 } from './m79/판본';

// LAB 몽골 M79 「종점이에요」(11-27) — 12-04 판본 틀로 옮김: m79/판본/<KEY>.json마다 m79-<KEY> 하나(글이 다 찬 판본만). 몽골 기준 판은 MN이다.
// m79-scene은 장면 심사용(글 없이 핵심 칸과 소리만).
// 나라 인사 카드(11-12): 판본 글의 인사 칸(hello)이 찬 판본은 머리 글 앞에 인사 장면(m79/Greeting.tsx)이 붙고 그만큼 길다. 빈 판본은 원본 그대로.
export const RemotionRoot: React.FC = () => (
  <>
    {판본들.map(({ key, pack }) =>
      pack.hello ? (
        <Composition key={key} id={`m79-${key}`} component={FilmGreet} defaultProps={{ p: pack, k: key }} durationInFrames={TOTAL_FRAMES + greetFrames(pack)} fps={FPS} width={1080} height={1920} />
      ) : (
        <Composition key={key} id={`m79-${key}`} component={Film} defaultProps={{ p: pack }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      ),
    )}
    <Composition id="m79-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
  </>
);
