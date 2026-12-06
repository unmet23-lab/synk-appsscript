// E59만의 서체 — 머리 글 종이 띠의 연필 손글씨(나눔손글씨 펜, OFL). 틀 파일(fonts.ts)은 고치지 않는다(tools/편틀).
import { loadFont } from '@remotion/fonts';
import { continueRender, delayRender, staticFile } from 'remotion';

export const PEN = "'Nanum Pen Script', 'SUIT', sans-serif";

const handle = delayRender('편서체');
loadFont({ family: 'Nanum Pen Script', url: staticFile('fonts/NanumPenScript-Regular.ttf'), weight: '400', display: 'block' })
  .then(() => continueRender(handle))
  .catch((e) => {
    throw new Error(`편서체 등록 실패 — public/fonts/NanumPenScript-Regular.ttf를 확인한다. ${String(e)}`);
  });
