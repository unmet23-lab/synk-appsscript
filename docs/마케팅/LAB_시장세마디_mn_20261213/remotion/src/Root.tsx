import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, Film, FPS } from './m91/Film';
import { FILM, fr } from './m91/data';

// m91 = 게시 판(본편) · m91-cover = 표지
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="m91" component={Film} durationInFrames={fr(FILM)} fps={FPS} width={1080} height={1920} />
    <Composition id="m91-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
