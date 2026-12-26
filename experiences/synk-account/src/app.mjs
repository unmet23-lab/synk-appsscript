import { createClient } from '@supabase/supabase-js';
import { readConfig } from './core.mjs';
import { mountPortal } from './portal.mjs';
import { speakSignIn } from './sign-in-words.mjs';
speakSignIn({ sorry: '요청을 마치지 못했어요. 입력 내용을 확인하고 다시 시도해 주세요.', accountEnglish: true });
import { mountLobbyOrb } from './platform-lobby.mjs';
// 플랫폼 입구에서 넘어온 양식(노랑 로비)에만 보이는 구: 적는 칸을 보고 비밀번호 칸에서 눈을 감는다. 보이고 말고는 id.css가 정한다.
if (typeof document !== 'undefined' && document.body) mountLobbyOrb(document.body);
import { publicLoginSettings } from './google-auth.mjs';
async function start() {
  let raw;
  try { const response = await fetch('./config.json', { cache: 'no-store' });if (response.ok) raw = await response.json(); } catch { /* A missing public config is a visible setup state. */ }
  const config = readConfig(raw || { version: 1 }, location.href);
  const loginSettings = config.configured ? publicLoginSettings(config) : { google: false, phone: false };
  const sdk = config.configured ? createClient(config.supabaseUrl, config.supabasePublishableKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } }) : null;
  await mountPortal({ config, sdk, loginSettings });
}
start().catch(error => { const notice = document.getElementById('notice');notice.textContent = error.message;notice.classList.add('error');document.getElementById('setup').hidden = false; });
