import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 끝 안내 「이 한 줄은 아래 글에」는 인스타 캡션 · 유튜브 설명란 · 틱톡 글 모두에 맞아 세 판이 같은 영상을 쓴다.
// scene = 한 장면 심사용(끝없는 처리방침 → 한 줄로 접힘 → 받은 세 줄 → 첫 줄의 미국 서버, 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="policy" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
