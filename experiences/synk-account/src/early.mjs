// 로그인 화면(index.html)과 돌아오는 화면(client.html)의 <head>에서 맨 먼저 도는 작은 묶음. 전체 묶음(app, client)이 오기 전에 보이는 글만 고르신 말로 바꿔,
// 느린 인터넷에서도 한국어가 먼저 스치지 않게 한다. 전체 표가 뜨면 물러난다(overlay.mjs의 HANDOVER).
import { signInLanguage } from './account-language.mjs';
import { startOverlay } from './overlay.mjs';
import { FIRST, ACCOUNT } from './sign-in-first.mjs';

const lang = signInLanguage();
if (lang !== 'ko') {
  const words = new Map(FIRST.map(([ko, en, mn]) => [ko, lang === 'en' ? en : mn]));
  startOverlay({ lang, keep: lang === 'mn' ? ACCOUNT : '', find: (text, element) => element?.closest(ACCOUNT) ? null : words.get(text.replace(/\s+/g, ' ').trim()) ?? null });
}
