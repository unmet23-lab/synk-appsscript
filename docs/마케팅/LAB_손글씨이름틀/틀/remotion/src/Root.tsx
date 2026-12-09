import './lib/fonts';
import React from 'react';
import { Composition } from 'remotion';
import * as NameFilm from './name/Film';
import { FPS, TOTAL_FRAMES } from './name/timeline';

// LAB 손글씨이름 틀 — 이름 · 음절 · 언어 · 변주는 ./name/config.ts(새편.mjs가 편마다 찍는다)
// 구성 이름은 name-<언어>(몽골 편은 예전 그대로 name-mn). TOP3 변주는 세 이름을 차례로 쓰는 Top3Film이 그린다.
// 옛 몽골 편(Film만 내보내는 옛 Film.tsx)을 --보충해 이 Root.tsx만 새로 받아도 깨지지 않게 Film.tsx를 통째로 읽는다(2026-12-09 GPT r1 GA2) —
// LANG · VARIANT · Top3Film · TOP3_FRAMES가 없으면 name-mn 단독(Film · TOTAL_FRAMES)이다. Top3는 Film.tsx가 다시 내보낸다(Root는 Top3 파일을 직접 부르지 않는다).
type NameFilmModule = { Film: React.FC; LANG?: string; VARIANT?: string; Top3Film?: React.FC; TOP3_FRAMES?: number };
const M: NameFilmModule = NameFilm;
const Film = M.Film;
const lang = 'LANG' in M && M.LANG ? M.LANG : 'mn';
const variant = 'VARIANT' in M && M.VARIANT ? M.VARIANT : '단독';
const top3 = variant === 'TOP3' && M.Top3Film && typeof M.TOP3_FRAMES === 'number' ? { component: M.Top3Film, frames: M.TOP3_FRAMES } : null;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id={`name-${lang}`} component={top3 ? top3.component : Film} durationInFrames={top3 ? top3.frames : TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
  </>
);
