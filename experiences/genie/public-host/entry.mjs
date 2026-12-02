import { genieAccountMeta } from './config.mjs';
import '../public/legacy-restore-guard.mjs';

async function start() {
  const response = await fetch('/id/config.json', {
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('PUBLIC_ACCOUNT_UNAVAILABLE');
  const values = genieAccountMeta(await response.json(), document.querySelector('meta[name="genie-account-origin"]').content, location.href);
  for (const [name, content] of Object.entries(values)) {
    const meta = document.createElement('meta');
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
  }
  await import('../public/app.mjs');
}

start().catch(() => {
  const alert = document.createElement('div');
  alert.setAttribute('role', 'alert');
  const message = document.createElement('h1');
  message.className = 'title';
  message.tabIndex = -1;
  message.textContent = 'SYNK ID 연결을 확인하지 못했어요.';
  alert.append(message);
  const retry = document.createElement('button');
  retry.className = 'pill line';
  retry.textContent = '다시 연결';
  retry.addEventListener('click', () => location.reload());
  document.querySelector('#main').replaceChildren(alert, retry);
  message.focus();
  const badge = document.querySelector('#mode-badge');
  if (badge) badge.textContent = '연결 오류';
});
