import { readConfig } from '../../synk-account/src/core.mjs';

/** Exactly one HTTP(S) origin can enter the generated connect-src directive. */
export function accountOrigin(value) {
  const url = new URL(value);
  const loopback = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if ((url.origin !== value && url.origin + '/' !== value) ||
      (!/^[a-z0-9.-]+$/i.test(url.hostname) && !loopback) ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) {
    throw new Error('INVALID_PUBLIC_ACCOUNT_ORIGIN');
  }
  return url.origin;
}

/** Consume the portal's public settings, sharing the SDK's canonical project and storage key. */
export function genieAccountMeta(raw, expected, pageUrl) {
  const portal = new URL('/id/', pageUrl);
  const origin = accountOrigin(expected);
  const config = readConfig(raw, portal.href);
  const key = config.supabasePublishableKey;
  if (accountOrigin(config.supabaseUrl) !== origin || accountOrigin(config.accountApiUrl) !== origin ||
      (raw.portalUrl && new URL(raw.portalUrl).href !== portal.href) ||
      typeof key !== 'string' || key.length > 4096 ||
      !(/^(?:sb_publishable_[A-Za-z0-9_-]{8,}|[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(key))) {
    throw new Error('INVALID_PUBLIC_ACCOUNT_CONFIG');
  }
  return { 'genie-api-base': origin + '/functions/v1/synk-genie', 'genie-auth-url': origin, 'genie-auth-key': key };
}
