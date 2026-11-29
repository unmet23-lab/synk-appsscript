import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, Scene } from './Film';
import { FPS, SCENE_DUR, TOTAL } from './timeline';

// 판 하나 — 끝 안내 「보낸 두 줄은 아래 글에」는 인스타 캡션 · 유튜브 설명란 · 틱톡 글 모두에 맞아 세 판이 같은 영상을 쓴다.
// scene = 한 장면 심사용(멈춘 엄지 → 보내기 전 긴 문자 → 「경고처럼」 읽힌 줄 → 전후, 글 · 말 없이)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="send" component={Film} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_DUR * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
