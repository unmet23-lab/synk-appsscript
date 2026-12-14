import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { FPS, MessengerScene, T } from './e67/Messenger';
import { Cover, FILM, Film } from './e67/Film';

// E67 「ㄱㅇㅇ = 귀여워」 — 12-14 15시 회차: 한 장면 먼저(5 · 6칸 메신저) · 편 조립(몽글 칸은 Flow 영상이 들기 전까지 시작 그림)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e67" component={Film} durationInFrames={Math.round(FILM * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="e67-scene" component={MessengerScene} durationInFrames={Math.round(T.end * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="e67-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
