// 참여그래픽 틀 서체 — 대표 홈페이지 v13 에디토리얼 짝(SUIT Variable · Inter Tight Variable 300 대 800 · DM Mono 300 · 500).
// 글꼴 파일은 틀에 두지 않는다 — docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs가 편을 세울 때 docs/브랜드_폰트에서 public/fonts/로 복사한다.
// 못 받으면 렌더가 멈춘다(조용히 다른 서체로 나오는 것보다 낫다).
import { loadFont } from '@remotion/fonts';
import { continueRender, delayRender, staticFile } from 'remotion';

// 일본어 편 — SUIT · Inter Tight에 없는 가나 · 한자는 Windows 일본어 시스템 서체로 받는다.
export const KO = "'SUIT', 'Yu Gothic', 'Meiryo', sans-serif";
export const LATIN = "'Inter Tight', 'SUIT', 'Yu Gothic', 'Meiryo', sans-serif";
export const MONO = "'DM Mono', 'SUIT', 'Yu Gothic', 'Meiryo', monospace";

const handle = delayRender('fonts');
Promise.all([
  loadFont({ family: 'SUIT', url: staticFile('fonts/SUIT-Variable.woff2'), weight: '100 900', display: 'block' }),
  loadFont({ family: 'Inter Tight', url: staticFile('fonts/InterTight-Variable.woff2'), weight: '100 900', display: 'block' }),
  loadFont({ family: 'DM Mono', url: staticFile('fonts/DMMono-Light.ttf'), weight: '300', display: 'block' }),
  loadFont({ family: 'DM Mono', url: staticFile('fonts/DMMono-Medium.ttf'), weight: '500', display: 'block' }),
])
  .then(() => continueRender(handle))
  .catch((e) => {
    throw new Error(`서체 등록 실패 — public/fonts/에 글꼴이 없다. node docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs <편 폴더> --덮어쓰기 --실행 으로 다시 세우거나 docs/브랜드_폰트에서 복사한다. ${String(e)}`);
  });
