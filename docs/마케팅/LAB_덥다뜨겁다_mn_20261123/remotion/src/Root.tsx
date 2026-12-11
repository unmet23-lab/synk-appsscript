import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import { Scene, SCENE_FPS, SCENE_FRAMES } from './film/Scene';
import { Film, FPS, TOTAL_FRAMES } from './film/Film';
import { FilmGreet, greetFrames } from './film/Greeting';
import { 판본들 } from './film/판본';

// 11-23 LAB 몽골 M48 「더워 · 뜨거워」 — 우리편 원본 M29 「춥다 · 차갑다」(19.6초) 뼈대, 펠트 찜질방 휴게 바닥(기획.md 「원본 1:1」).
// deo-scene: 핵심 장면만(제작 절차 「한 장면 먼저」 — 글 없이 그 장면 소리째, 장면 v1 · v2).
// 판본 틀(12-11 밤 옮김): film/판본/<KEY>.json마다 m48-<KEY> 하나(글이 다 찬 판본만). 몽골 기준 판은 MN이다(옮기기 전 이름 m48-mn).
// 나라 인사 카드(11-12): 판본 글의 인사 칸(hello)이 찬 판본은 훅 앞에 인사 장면(film/Greeting.tsx)이 붙고 그만큼 길다. 빈 판본은 원본 그대로.
// 렌더는 편 폴더의 판본렌더.mjs <KEY…|전부> → 게시/판본/<KEY>/video.mp4 · cover.png
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="deo-scene" component={Scene} durationInFrames={SCENE_FRAMES} fps={SCENE_FPS} width={1080} height={1920} />
    {판본들.map(({ key, pack }) =>
      pack.hello ? (
        <Composition key={key} id={`m48-${key}`} component={FilmGreet} defaultProps={{ p: pack, k: key }} durationInFrames={TOTAL_FRAMES + greetFrames(pack)} fps={FPS} width={1080} height={1920} />
      ) : (
        <Composition key={key} id={`m48-${key}`} component={Film} defaultProps={{ p: pack }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      ),
    )}
  </>
);
