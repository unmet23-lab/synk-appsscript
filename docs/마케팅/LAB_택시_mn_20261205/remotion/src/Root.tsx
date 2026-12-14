import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare, TOTAL_FRAMES } from './m73/Film';
import { FilmGreet, greetFrames } from './m73/Greeting';
import { fr, SCENE_FROM, SCENE_TO } from './m73/data';
import { 판본들 } from './m73/판본';

// LAB 몽골 M73 「택시에서 네 마디」(12-05) — 12-13 밤 판본 틀로 옮김: m73/판본/<KEY>.json마다 m73-<KEY> 하나(글이 다 찬 판본만). 몽골 기준 판은 MN이다.
// 옮기기 전의 m73(몽골 게시 판)은 m73-MN이 되었다(글은 판본/MN.json). m73-scene은 장면 심사용(글 없이), m73-cover는 나간 몽골 표지(옮기기 전 그대로 — 판본 표지는 판본렌더.mjs가 coverAt 프레임으로 뜬다).
// 나라 인사 카드(11-12): 판본 글의 인사 칸(hello)이 찬 판본은 첫 칸 앞에 인사 장면(m73/Greeting.tsx)이 붙고 그만큼 길다. 빈 판본은 원본 그대로.
// 렌더는 편 폴더의 판본렌더.mjs <KEY…|전부> → 게시/판본/<KEY>/video.mp4 · cover.png
export const RemotionRoot: React.FC = () => (
  <>
    {판본들.map(({ key, pack }) =>
      pack.hello ? (
        <Composition key={key} id={`m73-${key}`} component={FilmGreet} defaultProps={{ p: pack, k: key }} durationInFrames={TOTAL_FRAMES + greetFrames(pack)} fps={FPS} width={1080} height={1920} />
      ) : (
        <Composition key={key} id={`m73-${key}`} component={Film} defaultProps={{ p: pack }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      ),
    )}
    <Composition id="m73-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m73-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
