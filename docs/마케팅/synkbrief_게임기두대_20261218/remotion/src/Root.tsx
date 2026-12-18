import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 12-18 집중 운영으로 브리핑은 유튜브 판(과 SHIFT 네이버 블로그)만 만든다.
// scene = 한 장면 심사용(폰 체크 · 엄지 · 금 → 상자 챙김, 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="game" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
