import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 끝 안내 「목록 끝에 붙일 한 줄, 영상 아래 설명에」는 인스타 캡션 · 유튜브 설명란 · 틱톡 글 모두에 맞아 세 판이 같은 영상을 쓴다.
// scene = 한 장면 심사용(포스트잇 앞 멈춘 손가락 → 오늘 7개 → 일곱 장에서 두 장만 남음, 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="todo" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
