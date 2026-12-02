import { CHARACTER_NAMES } from '../../../packages/genie/src/schema.mjs';

export const SCENE_FILES = ['mongle-welcome.webp', 'mongle-envelope-sealed.webp', 'mongle-envelope-opened.webp', 'mongle-export-ready.webp'];

export const mascotUrl = file => `./assets/mascot/${encodeURIComponent(file)}`;

export function geniePortrait(character, expressionFile, { stage, firstActGreeting } = {}) {
  if (character === 'mongle' && stage === 'greeting' && firstActGreeting) {
    return { src: './scenes/mongle-welcome.webp', alt: '몽글이 열린 수첩과 선택 카드 두 장 옆에서 고개를 기울이고 있어요.' };
  }
  return { src: mascotUrl(expressionFile), alt: `${CHARACTER_NAMES[character]} ${expressionFile.replace(/^.*_|\.webp$/g, '')} 표정` };
}

const MONGLE_SCENES = {
  'envelope-sealed': { src: './scenes/mongle-envelope-sealed.webp', alt: '몽글이 코랄 봉랍으로 봉인한 예측 봉투 옆을 호기심 어린 눈으로 바라보고 있어요.' },
  'envelope-opened': { src: './scenes/mongle-envelope-opened.webp', alt: '몽글이 열린 예측 봉투와 카드 옆에서 눈웃음을 짓고 있어요.' },
  'export-ready': { src: './scenes/mongle-export-ready.webp', alt: '몽글이 코랄 책갈피가 꽂힌 지침 수첩 옆에서 눈웃음을 짓고 있어요.' },
};

/** 몽글 전용 장면. 다른 캐릭터를 고른 사용자에게는 띄우지 않는다. */
export function genieScene(character, sceneKey) {
  if (character !== 'mongle' || !Object.hasOwn(MONGLE_SCENES, sceneKey)) return null;
  return { ...MONGLE_SCENES[sceneKey], width: 800, height: 450 };
}
