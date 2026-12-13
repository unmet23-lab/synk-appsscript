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

/**
 * 같은 출처 /id/config.json의 공개 설정을 읽어 커뮤니티 서버 함수 주소와 공개 키를 정한다.
 * 모티프 공개 판과 계정 포털(/id/)이 쓰는 공개 설정 검사와 같은 검사를 한다.
 */
export function communityAccountConfig(raw, expected, pageUrl) {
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
  return { apiBase: origin + '/functions/v1', authUrl: origin, apikey: key, portalUrl: portal.href };
}
