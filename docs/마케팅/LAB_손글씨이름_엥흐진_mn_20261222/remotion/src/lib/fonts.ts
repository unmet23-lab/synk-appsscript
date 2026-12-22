// 서체 등록. 못 받으면 렌더가 멈춘다(조용히 다른 서체로 나오는 것보다 낫다).
import { loadFont } from '@remotion/fonts';
import { continueRender, delayRender, staticFile } from 'remotion';

export const KO = "'SUIT', 'Inter Tight', sans-serif";
// 키즈판 현지어판(10-18)은 KidsFilm이 --kids-font에 그 언어 글꼴 줄을 깐다. 변수가 없으면 원래 줄 그대로다.
export const EN = "var(--kids-font, 'Inter Tight', 'SUIT', sans-serif)";
export const MONO = "'DM Mono', 'SUIT', monospace";

const handle = delayRender('fonts');
Promise.all([
  loadFont({ family: 'SUIT', url: staticFile('fonts/SUIT-Variable.woff2'), weight: '100 900', display: 'block' }),
  loadFont({ family: 'Inter Tight', url: staticFile('fonts/InterTight-Medium.ttf'), weight: '500', display: 'block' }),
  loadFont({ family: 'Inter Tight', url: staticFile('fonts/InterTight-SemiBold.ttf'), weight: '600', display: 'block' }),
  loadFont({ family: 'Inter Tight', url: staticFile('fonts/InterTight-Bold.ttf'), weight: '700 900', display: 'block' }),
  loadFont({ family: 'DM Mono', url: staticFile('fonts/DMMono-Medium.ttf'), weight: '500', display: 'block' }),
])
  .then(() => continueRender(handle))
  .catch((e) => {
    throw new Error(`서체 등록 실패 — public/fonts/에 글꼴이 없다. docs/브랜드_폰트의 원본을 node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <몽골이름> --보충 --실행 으로 빠진 글꼴만 채운다(이미 있는 설정 · 기획 · 대본 · 준비.json은 건드리지 않는다). ${String(e)}`);
  });
