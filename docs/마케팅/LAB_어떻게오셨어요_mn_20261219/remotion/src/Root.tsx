import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare, TOTAL_FRAMES } from './m118/Film';
import { FilmGreet, greetFrames } from './m118/Greeting';
import { fr, SCENE_FROM, SCENE_TO } from './m118/data';
import { 판본들 } from './m118/판본';

// LAB 몽골 M118 「어떻게 오셨어요?」(12-19) — 판본 틀: m118/판본/<KEY>.json마다 m118-<KEY> 하나(글이 다 찬 판본만). 몽골 기준 판은 MN이다.
// m118 = 몽골 게시 판(본편, 글은 판본/MN.json) · m118-scene = 한 장면 먼저(글 없음) · m118-cover = 몽골 표지(판본 표지는 판본렌더.mjs가 coverAt 프레임으로 뜬다)
// 나라 인사 카드(11-12): 판본 글의 인사 칸(hello)이 찬 판본은 첫 칸 앞에 인사 장면(m118/Greeting.tsx)이 붙고 그만큼 길다. 빈 판본은 원본 그대로.
// 렌더는 편 폴더의 판본렌더.mjs <KEY…|전부> → 게시/판본/<KEY>/video.mp4 · cover.png
const MN = 판본들.find((x) => x.key === 'MN')?.pack;

export const RemotionRoot: React.FC = () => (
  <>
    {MN ? <Composition id="m118" component={Film} defaultProps={{ p: MN }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} /> : null}
    <Composition id="m118-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m118-cover" component={Cover} defaultProps={{ p: MN }} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    {판본들.map(({ key, pack }) =>
      pack.hello ? (
        <Composition key={key} id={`m118-${key}`} component={FilmGreet} defaultProps={{ p: pack, k: key }} durationInFrames={TOTAL_FRAMES + greetFrames(pack)} fps={FPS} width={1080} height={1920} />
      ) : (
        <Composition key={key} id={`m118-${key}`} component={Film} defaultProps={{ p: pack }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      ),
    )}
  </>
);
