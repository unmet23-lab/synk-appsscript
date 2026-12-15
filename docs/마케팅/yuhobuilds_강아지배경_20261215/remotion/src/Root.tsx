import { Composition } from 'remotion';
import './lib/fonts';
import { Film, TOTAL } from './ig/Film';

const size = { fps: 30, width: 1080, height: 1920 } as const;

export const RemotionRoot: React.FC = () => (
  <>
    {/* 본편(인스타 · 댓글 키워드 DM) */}
    <Composition id="main" component={Film} durationInFrames={TOTAL} {...size} defaultProps={{ bgm: true, voice: true, ending: 'dm' as const }} />
    {/* 키워드 DM이 없는 판(유튜브 · 스레드 · 링크드인 · 티스토리) */}
    <Composition id="post" component={Film} durationInFrames={TOTAL} {...size} defaultProps={{ bgm: true, voice: true, ending: 'post' as const }} />
    {/* 음악만(음악층 검사) */}
    <Composition id="musiconly" component={Film} durationInFrames={TOTAL} {...size} defaultProps={{ bgm: true, voice: false, ending: 'dm' as const }} />
  </>
);
