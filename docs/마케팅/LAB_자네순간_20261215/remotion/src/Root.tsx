import React from 'react';
import { Composition } from 'remotion';
import './lib/fonts';
import { Cover, FILM, FPS, Film, SCENE, Scene } from './e74/Film';

// E74 「자! — 같은 소리, 네 순간」 — 12-15 15시 회차: 한 장면 먼저(5~7칸 교실) · 편 틀(아직 안 구운 샷은 빈 판)
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="e74" component={Film} durationInFrames={Math.round(FILM * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="e74-scene" component={Scene} durationInFrames={Math.round(SCENE.len * FPS)} fps={FPS} width={1080} height={1920} />
    <Composition id="e74-cover" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} />
  </>
);
