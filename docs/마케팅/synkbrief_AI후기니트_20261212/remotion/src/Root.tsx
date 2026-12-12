import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 끝 말 「인터넷으로 옷 사는 엄마나 언니에게 바로 보내 두세요」는 인스타 · 유튜브 · 틱톡 모두에 맞아 세 판이 같은 영상을 쓴다.
// scene = 한 장면 심사용(훅 → 상세페이지 사진 「AI」, 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="knit" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
