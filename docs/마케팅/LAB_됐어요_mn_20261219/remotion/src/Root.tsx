import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare, TOTAL_FRAMES } from './m115/Film';
import { fr, SCENE_FROM, SCENE_TO } from './m115/data';
import { 판본들 } from './m115/판본';

// LAB 몽골 M115 「됐어요」 — M112 판본 틀을 본떴다. 몽골 기준 판은 MN이다.
// m115 = 몽골 게시 판(본편, 글은 판본/MN.json) · m115-scene = 한 장면 먼저(말풍선 없음) · m115-cover = 몽골 표지
// m115-preview = 굽기 전 이야기 확인(시작 그림을 멈춘 영상으로 이어 본다, public/still)
const MN = 판본들.find((x) => x.key === 'MN')?.pack;

export const RemotionRoot: React.FC = () =>
  MN ? (
    <>
      <Composition id="m115" component={Film} defaultProps={{ p: MN }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      <Composition id="m115-preview" component={Film} defaultProps={{ p: MN, 미리보기: true }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      <Composition id="m115-scene" component={SceneBare} defaultProps={{ p: MN }} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
      <Composition id="m115-cover" component={Cover} defaultProps={{ p: MN }} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    </>
  ) : null;
