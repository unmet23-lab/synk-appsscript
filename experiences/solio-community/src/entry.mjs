import { communityAccountConfig } from './config.mjs';
import { createCommunityAuth, createMockAuth } from './auth.mjs';
import { createCommunityApi } from './api.mjs';
import { createMockFetch, parseMockOptions } from './mock.mjs';
import { mountCommunity } from './app.mjs';

const meta = name => document.querySelector(`meta[name="${name}"]`)?.content?.trim() || '';

/** 흉내 서버는 개발 서버이거나 내 컴퓨터에서 ?mock=1로 열었을 때만 쓴다. 공개 주소에서는 켜지지 않는다. */
export function mockRequested(loc = location, mode = meta('community-mode')) {
  if (mode === 'mock') return true;
  return new URLSearchParams(loc.search).get('mock') === '1' && ['localhost', '127.0.0.1'].includes(loc.hostname);
}

async function start() {
  if (mockRequested()) {
    const options = parseMockOptions(location.search);
    const auth = createMockAuth({ signedIn: Boolean(options.user) });
    const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth, fetcher: createMockFetch(options) });
    document.documentElement.dataset.mode = 'mock';
    mountCommunity({ api, auth });
    return;
  }
  const response = await fetch('/id/config.json', {
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('PUBLIC_ACCOUNT_UNAVAILABLE');
  const config = communityAccountConfig(await response.json(), meta('community-account-origin'), location.href);
  const auth = await createCommunityAuth(config).open();
  const api = createCommunityApi({ apiBase: config.apiBase, apikey: config.apikey, auth });
  mountCommunity({ api, auth });
}

start().catch(() => {
  const box = document.createElement('div');
  box.className = 'state';
  box.setAttribute('role', 'alert');
  const title = document.createElement('h1');
  title.className = 'state-title';
  title.tabIndex = -1;
  title.textContent = '커뮤니티를 여는 데 필요한 연결을 확인하지 못했습니다.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'pill line';
  retry.textContent = '다시 연결';
  retry.addEventListener('click', () => location.reload());
  box.append(title, retry);
  document.getElementById('main').replaceChildren(box);
  title.focus();
});
