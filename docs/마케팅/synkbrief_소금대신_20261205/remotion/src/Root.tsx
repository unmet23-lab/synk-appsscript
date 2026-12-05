import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 끝 말 「부모님 휴대폰에 바로 보내 두세요」는 인스타 · 유튜브 · 틱톡 모두에 맞아 세 판이 같은 영상을 쓴다.
// scene = 한 장면 심사용(흰 가루 → 응급실, 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="salt" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
