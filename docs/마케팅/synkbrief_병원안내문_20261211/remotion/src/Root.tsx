import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 끝 말 「안내문을 AI로 만드는 동료에게 바로 보내 두세요」는 인스타 · 유튜브 · 틱톡 모두에 맞아 세 판이 같은 영상을 쓴다.
// scene = 한 장면 심사용(맨 윗줄에서 멈춘 손가락 → 안내문 맨 윗줄 「지시문」, 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="clinic" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
