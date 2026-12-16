import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const 추론 = require('C:/Users/q1212/Documents/SYNK-appsscript/tools/lib/허깅페이스추론.js');
const 줄 = JSON.parse(process.argv[2]);
const 질문 = `아래는 유튜브 영상에서 귀로 한 번만 들리는 말이다. 화면은 볼 수 없다. 앞뒤 사정도 모른다.
줄마다 한 번 듣고 뜻을 바로 알겠으면 「바로」, 잠깐 생각해야 알겠으면 「생각」, 모르겠으면 「모름」으로 판정하고, 들린 뜻을 한 문장으로 적어라.
JSON 배열로만 답하라: [{"판정":"바로|생각|모름","뜻":"…"}, …]
${줄.map((g, i) => `${i + 1}. ${g}`).join('\n')}`;
const 결과 = {};
for (const 모델 of ['빠름', '추론', '대형']) {
  const 답 = await 추론.묻기(질문, { 모델, 최대토큰: 모델 === '추론' ? 16000 : 6000 });
  const 글 = typeof 답 === 'string' ? 답 : (Object.values(답).find((v) => typeof v === 'string' && v.includes('판정')) || '');
  const m = 글.replace(/<think>[\s\S]*?<\/think>/g, '').match(/\[[\s\S]*\]/);
  결과[모델] = m ? JSON.parse(m[0]) : 글;
}
console.log(JSON.stringify(결과, null, 1));
