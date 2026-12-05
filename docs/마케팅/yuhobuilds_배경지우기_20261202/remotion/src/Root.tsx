import { Composition } from 'remotion';
import './lib/fonts';
import { Film, Scene, SCENE_LEN, TOTAL, TOTAL_CLIP, TOTAL_POST } from './ig/Film';

export const RemotionRoot: React.FC = () => (
  <>
    {/* 본편(인스타 · 댓글 키워드 DM): npx remotion render src/index.ts main out/m1.mp4 */}
    <Composition id="main" component={Film} durationInFrames={TOTAL} fps={30} width={1080} height={1920} defaultProps={{ bgm: true, voice: true, ending: 'dm' as const }} />
    {/* 키워드 DM이 없는 판(유튜브 · 스레드 · 링크드인 · 티스토리): 자료 안내 말이 「게시글에 적어 뒀어요」 */}
    <Composition id="post" component={Film} durationInFrames={TOTAL_POST} fps={30} width={1080} height={1920} defaultProps={{ bgm: true, voice: true, ending: 'post' as const }} />
    {/* SYNK SHIFT 네이버 클립 판: AI 캐릭터 배지 · 가상 예시 안전 자막 · 아래 블로그 버튼 안내 · SYNK SHIFT 엔딩 */}
    <Composition id="clip" component={Film} durationInFrames={TOTAL_CLIP} fps={30} width={1080} height={1920} defaultProps={{ bgm: true, voice: true, ending: 'clip' as const }} />
    {/* 음악만(음악층 검사) */}
    <Composition id="musiconly" component={Film} durationInFrames={TOTAL} fps={30} width={1080} height={1920} defaultProps={{ bgm: true, voice: false }} />
    {/* 핵심 장면만(장면 심사 · 제목 없이) */}
    <Composition id="scene" component={Scene} durationInFrames={Math.round(SCENE_LEN * 30)} fps={30} width={1080} height={1920} />
    {/* 핵심 장면 + 제목(장면 심사 · 시청자가 보는 그대로) */}
    <Composition id="scenet" component={Scene} durationInFrames={Math.round(SCENE_LEN * 30)} fps={30} width={1080} height={1920} defaultProps={{ title: true }} />
  </>
);
