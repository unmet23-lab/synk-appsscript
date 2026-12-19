import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS, SceneBare, TOTAL_FRAMES } from './m119/Film';
import { FilmGreet, greetFrames } from './m119/Greeting';
import { fr, SCENE_FROM, SCENE_TO } from './m119/data';
import { 판본들 } from './m119/판본';

// LAB 몽골 M119 「어디 가세요?」(12-19) — 판본 틀: m119/판본/<KEY>.json마다 m119-<KEY> 하나(글이 다 찬 판본만). 몽골 기준 판은 MN이다.
// m119 = 몽골 게시 판(본편, 글은 판본/MN.json) · m119-scene = 한 장면 먼저(글 없음) · m119-cover = 몽골 표지(판본 표지는 판본렌더.mjs가 coverAt 프레임으로 뜬다)
// 나라 인사 카드(11-12): 판본 글의 인사 칸(hello)이 찬 판본은 첫 칸 앞에 인사 장면(m119/Greeting.tsx)이 붙고 그만큼 길다. 빈 판본은 원본 그대로.
// 렌더는 편 폴더의 판본렌더.mjs <KEY…|전부> → 게시/판본/<KEY>/video.mp4 · cover.png
const MN = 판본들.find((x) => x.key === 'MN')?.pack;

export const RemotionRoot: React.FC = () => (
  <>
    {MN ? <Composition id="m119" component={Film} defaultProps={{ p: MN }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} /> : null}
    <Composition id="m119-scene" component={SceneBare} durationInFrames={fr(SCENE_TO - SCENE_FROM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m119-cover" component={Cover} defaultProps={{ p: MN }} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    {판본들.map(({ key, pack }) =>
      pack.hello ? (
        <Composition key={key} id={`m119-${key}`} component={FilmGreet} defaultProps={{ p: pack, k: key }} durationInFrames={TOTAL_FRAMES + greetFrames(pack)} fps={FPS} width={1080} height={1920} />
      ) : (
        <Composition key={key} id={`m119-${key}`} component={Film} defaultProps={{ p: pack }} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      ),
    )}
  </>
);
