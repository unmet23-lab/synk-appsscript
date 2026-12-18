import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare, TOTAL_FRAMES } from './m112/Film';
import { fr, SCENE_FROM, SCENE_TO } from './m112/data';
import { 판본들 } from './m112/판본';

// LAB 몽골 M112 「물은 셀프」(12-19 21:00) — M110 판본 틀을 본떴다. 몽골 기준 판은 MN이다.
// m112 = 몽골 게시 판(본편, 글은 판본/MN.json) · m112-scene = 한 장면 먼저(말풍선 없음) · m112-cover = 몽골 표지
const MN = 판본들.find((x) => x.key === 'MN')?.pack;

export const RemotionRoot: React.FC = () =>
  MN ? (
    <>
      <Composition id="m112" component={Film} defaultProps={{ p: MN }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      <Composition id="m112-scene" component={SceneBare} defaultProps={{ p: MN }} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
      <Composition id="m112-cover" component={Cover} defaultProps={{ p: MN }} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    </>
  ) : null;
