import './lib/fonts';
import React from 'react';
import { Composition, Still } from 'remotion';
import { Cover } from './play/Cover';
import { Film } from './play/Film';
import { TOTAL_FRAMES } from './play/timeline';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="play-pt-BR" component={Film} durationInFrames={TOTAL_FRAMES} fps={30} width={1080} height={1920} />
    <Still id="cover-pt-BR" component={Cover} width={1080} height={1920} />
  </>
);
